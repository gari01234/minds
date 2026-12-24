import SwiftUI
import WebKit
import UIKit

// Bridge to the already deployed MINDS web application. It has no access to
// Keychain, privileged credentials, native task mutations or Apple approvals.
// One session per account: Persönlich shows Window (MINDS), Office shows TBA Office.
// Each has its own web view and its own website data (cookies, local storage).
@MainActor
final class MINDSWebPortalSession: NSObject, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    static let homeURL = URL(string: "https://gari01234.github.io/minds/isabella/")!
    static let officeHomeURL = URL(string: "https://tbarchitekten.github.io/app/")!
    // A fixed identifier: the office's website data survives app launches, apart from Window's.
    private static let officeDataStoreID = UUID(uuidString: "6F1C2A4E-0B7D-4C3A-9E51-7A0D2B3C4F10")!

    let account: WindowAccount
    private var made: WKWebView?
    private var started = false
    // Files on their way from a page, and those waiting for the share sheet.
    private var saving: [ObjectIdentifier: URL] = [:]
    private var saved: [URL] = []
    private var saveFailed = false
    private var sharing: Task<Void, Never>?

    init(account: WindowAccount = .personal) {
        self.account = account
        super.init()
    }

    var startURL: URL { account == .office ? Self.officeHomeURL : Self.homeURL }
    var trustedHost: String { account == .office ? "tbarchitekten.github.io" : "gari01234.github.io" }
    // Sections the app may open in this account (the fragment #section=…).
    var sections: [String] {
        account == .office
            ? ["assistant", "feed", "calendar", "work", "tools", "projects", "plans"]
            : ["assistant", "feed", "bandeja", "ideas", "work", "calendar", "readings", "thoughts"]
    }
    private var dataStore: WKWebsiteDataStore {
        account == .office ? WKWebsiteDataStore(forIdentifier: Self.officeDataStoreID) : .default()
    }

    // The top-level page of this account's site, over https on the default port.
    func trusts(_ origin: WKSecurityOrigin) -> Bool {
        origin.protocol == "https" && origin.host.lowercased() == trustedHost && origin.port == 0
    }

    // Set by AppModel: the app owns the session; the bridge only asks for it.
    var sessionProvider: (() async throws -> BridgeSession?)?
    var onSignOut: (() async -> Void)?
    var onSessionLost: (() -> Void)?
    var onNavigate: ((String, [String: String]) -> Void)?
    var onBadge: ((Int) -> Void)?
    var onSwitchAccount: ((WindowAccount) -> Void)?
    // The other account's events for this page's calendar (read-only); nil when that account is signed out.
    var otherCalendar: ((String, String) async throws -> [[String: Any]]?)?

    // The web view is made the first time the page is shown, never at launch.
    // AppModel (and this session) are created before UIApplicationMain; a web
    // view made then keeps gesture recognizers UIKit never registered, and the
    // first touch aborts the app in -[UIGestureRecognizer _delayTouch:forEvent:]
    // (TestFlight build 9, iOS 27).
    var webView: WKWebView {
        if let made { return made }
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = dataStore
        // Marks requests from the app; the web app detects app mode by the bridge.
        configuration.applicationNameForUserAgent = "WindowApp/1.0"
        configuration.allowsInlineMediaPlayback = true
        // A page opens a file after asking the server for its address; that must not count as a pop-up.
        // Nothing opens inside the app: createWebViewWith hands every address on.
        configuration.preferences.javaScriptCanOpenWindowsAutomatically = true
        let bridge = WindowNativeBridge()
        bridge.portal = self
        configuration.userContentController.addScriptMessageHandler(
            bridge, contentWorld: .page, name: WindowNativeBridge.name)
        let view = WKWebView(frame: .zero, configuration: configuration)
        // The page draws under the status bar and home indicator itself
        // (viewport-fit=cover + env(safe-area-inset-*)), exactly as in Safari.
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.isOpaque = false
        view.backgroundColor = .systemBackground
        view.scrollView.backgroundColor = .systemBackground
        view.navigationDelegate = self
        view.uiDelegate = self
        made = view
        return view
    }

    // Microphone for talking to Isabella: only MINDS pages may ask, and iOS still
    // shows its own permission prompt the first time.
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                 initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
                 decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(trusts(origin) ? .grant : .deny)
    }

    // If the page's process is ended by iOS (memory), reload instead of staying blank.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        Self.trace("web process ended, reloading")
        webView.reload()
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        Self.trace("loaded " + (webView.url?.absoluteString ?? "?"))
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        Self.trace("failed: " + error.localizedDescription)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
                 withError error: Error) {
        Self.trace("could not load: " + error.localizedDescription)
    }

    #if DEBUG
    // The simulator test of what a page asks of its browser: a question, a name, a file to save.
    private static let showsAskingPage = ProcessInfo.processInfo.arguments.contains("-WindowUITestPageAsks")
    private static let askingPage = """
    <!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
    <body style="font:20px -apple-system;padding:120px 20px"><button id="ask">Ask</button> <button id="name">Name</button>
    <button id="tell">Tell</button> <button id="twice">Twice</button> <button id="save">Save</button><p id="out" role="status">ready</p>
    <script>
    const say = t => { document.getElementById('out').textContent = t };
    document.getElementById('ask').onclick = () => say('asked: ' + confirm('Delete this task?'));
    document.getElementById('name').onclick = () => say('named: ' + prompt('New name:', 'Plan'));
    document.getElementById('tell').onclick = () => { alert('Saved.'); say('told') };
    document.getElementById('twice').onclick = () => say('twice: ' + confirm('First?') + ' ' + confirm('Second?'));
    document.getElementById('save').onclick = () => {
      const save = name => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob(['a;b'], { type: 'text/csv' }));
        a.download = name; document.body.append(a); a.click();
      };
      save('probe-list.csv'); say('clicked');
      setTimeout(() => { save('probe-letter.csv'); say('clicked twice') }, 5000);
    };
    </script></body>
    """
    #endif

    // Debug builds only (the simulator smoke test reads these lines from the system log).
    private static func trace(_ message: String) {
        #if DEBUG
        NSLog("WINDOW-WEB %@", message)
        #endif
    }

    func openIfNeeded() {
        guard !started else { return }
        show(section: "assistant")
    }

    // The app chooses the page's section through the URL fragment (#section=…).
    // A fragment-only change is a same-document navigation: the page is not reloaded.
    func show(section: String, extra: [String: String] = [:]) {
        guard sections.contains(section),
              let url = Self.sectionURL(section, extra: extra, home: startURL, allowed: sections) else { return }
        #if DEBUG
        if Self.showsAskingPage {
            if !started { started = true; webView.loadHTMLString(Self.askingPage, baseURL: startURL) }
            return
        }
        #endif
        if !started {
            started = true
            Self.trace("opening " + url.absoluteString)
            webView.load(URLRequest(url: url))
            return
        }
        guard webView.url?.absoluteString != url.absoluteString else { return }
        webView.load(URLRequest(url: url))
    }

    static func sectionURL(_ section: String, extra: [String: String] = [:], home: URL = MINDSWebPortalSession.homeURL,
                           allowed: [String] = ["assistant", "feed", "bandeja", "ideas", "work", "calendar", "readings", "thoughts"]) -> URL? {
        guard allowed.contains(section),
              var components = URLComponents(url: home, resolvingAgainstBaseURL: false) else { return nil }
        var fragment = URLComponents()
        fragment.queryItems = [URLQueryItem(name: "section", value: section)]
            + extra.keys.sorted().map { URLQueryItem(name: $0, value: extra[$0]) }
        // URLSearchParams reads "+" as a space: encode it.
        components.percentEncodedFragment = fragment.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
        return components.url
    }

    func refresh() {
        openIfNeeded()
        webView.reload()
    }

    // After signing in again, the page must ask the bridge for the new session.
    func reloadIfStarted() {
        guard started else { return }
        made?.reload()
    }

    // MARK: What a page asks of its browser

    // confirm(), prompt() and alert(). Without these three WebKit stays silent and answers «Cancel» by itself:
    // deleting a task or renaming a file did nothing in the app.
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo) async -> Bool {
        guard trusts(frame.securityOrigin) else { return false }
        return await ask(message, over: webView, cancel: cancelWord) != nil
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?,
                 initiatedByFrame frame: WKFrameInfo) async -> String? {
        guard trusts(frame.securityOrigin) else { return nil }
        return await ask(prompt, over: webView, cancel: cancelWord, text: defaultText ?? "")
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo) async {
        guard trusts(frame.securityOrigin) else { return }
        _ = await ask(message, over: webView, cancel: nil)
    }

    private var cancelWord: String { account == .office ? "Abbrechen" : "Cancelar" }

    // The app's own box over the page: what was typed ("" without a field), or nil for «Cancel».
    private func ask(_ message: String, over view: WKWebView, cancel: String?, text: String? = nil) async -> String? {
        await withCheckedContinuation { (waiting: CheckedContinuation<String?, Never>) in
            let answer = PageAnswer(waiting)
            let box = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            if let text {
                box.addTextField { field in
                    field.text = text
                    field.clearButtonMode = .whileEditing
                }
            }
            if let cancel {
                box.addAction(UIAlertAction(title: cancel, style: .cancel) { _ in answer.give(nil) })
            }
            let ok = UIAlertAction(title: "OK", style: .default) { [weak box] _ in
                answer.give(box?.textFields?.first?.text ?? "")
            }
            box.addAction(ok)
            box.preferredAction = ok
            if !present(box, over: view) { answer.give(nil) }
        }
    }

    // Over whatever the app shows right now (a sheet of its own included). False: the page is not on screen.
    private func present(_ controller: UIViewController, over view: WKWebView, shown: (() -> Void)? = nil) -> Bool {
        guard var top = view.window?.rootViewController else { return false }
        while let next = top.presentedViewController, !next.isBeingDismissed { top = next }
        if let popover = controller.popoverPresentationController {
            popover.sourceView = view
            popover.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 0, height: 0)
            popover.permittedArrowDirections = []
        }
        top.present(controller, animated: true, completion: shown)
        return true
    }

    // A file a page makes or offers for saving (PDF, Excel, Word, GAEB …) goes to the share sheet: from there to
    // «Dateien», to Mail or to a printer.
    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String) async -> URL? {
        let all = FileManager.default.temporaryDirectory.appendingPathComponent(account == .office ? "FromOffice" : "FromPages", isDirectory: true)
        if saving.isEmpty, saved.isEmpty, sharing == nil { try? FileManager.default.removeItem(at: all) }
        let folder = all.appendingPathComponent(UUID().uuidString, isDirectory: true)
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        } catch {
            return nil
        }
        let name = suggestedFilename.replacingOccurrences(of: "/", with: "-")
        let file = folder.appendingPathComponent(name.isEmpty ? "Window" : name)
        saving[ObjectIdentifier(download)] = file
        Self.trace("saving " + file.lastPathComponent)
        return file
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let file = saving.removeValue(forKey: ObjectIdentifier(download)) else { return }
        saved.append(file)
        shareInTurn()
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        saving.removeValue(forKey: ObjectIdentifier(download))
        Self.trace("could not save: " + error.localizedDescription)
        saveFailed = true
        shareInTurn()
    }

    private func shareInTurn() {
        guard sharing == nil else { return }
        sharing = Task { [weak self] in
            await self?.shareSaved()
            self?.sharing = nil
        }
    }

    // One sheet after another, each with everything that is ready. The system opens a sheet only when the sheet is
    // ready itself, and until then nobody seems to present it: so first «shown», then wait until it is gone.
    private func shareSaved() async {
        while !saving.isEmpty || !saved.isEmpty || saveFailed {
            guard let made else { return }
            if !saving.isEmpty || made.window == nil {
                await pause()
            } else if !saved.isEmpty {
                let files = saved
                saved = []
                let sheet = UIActivityViewController(activityItems: files, applicationActivities: nil)
                let seen = Seen()
                Self.trace("offering " + files.map(\.lastPathComponent).joined(separator: ", "))
                guard present(sheet, over: made, shown: { seen.yes = true }) else {
                    saved = files + saved
                    await pause()
                    continue
                }
                for _ in 0..<60 where !seen.yes { await pause() }
                while sheet.presentingViewController != nil { await pause() }
                Self.trace("sheet gone, it was shown: \(seen.yes)")
            } else {
                saveFailed = false
                _ = await ask(account == .office
                    ? "Die Datei ließ sich nicht sichern. Bitte noch einmal versuchen."
                    : "No se pudo guardar el archivo. Inténtalo otra vez.", over: made, cancel: nil)
            }
        }
    }

    private func pause() async { try? await Task.sleep(for: .milliseconds(300)) }

    // Same-origin MINDS and Theory are trusted pages. A link elsewhere opens
    // outside the embedded session; subframes keep their ordinary web policy.
    // In the office account the whole office site is trusted (app, start page, Terminplan).
    private func isMINDSPage(_ url: URL) -> Bool {
        guard url.scheme?.lowercased() == "https",
              url.host?.lowercased() == trustedHost,
              url.port == nil else { return false }
        if account == .office { return true }
        return url.path == "/minds" || url.path.hasPrefix("/minds/")
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let onOurPage = webView.url.map(isMINDSPage) ?? false
        if action.shouldPerformDownload {
            decisionHandler(onOurPage ? .download : .cancel)
            return
        }
        // A mail address or a phone number, also from a tool in a frame: Mail and Phone take it.
        if let url = action.request.url, ["mailto", "tel", "sms"].contains(url.scheme?.lowercased() ?? "") {
            if onOurPage { UIApplication.shared.open(url) }
            decisionHandler(.cancel)
            return
        }
        if action.targetFrame?.isMainFrame == false {
            // A tool in a frame turns to a file elsewhere: outside, or the tool would be gone.
            // (A new frame has no request yet, although the header promises one.)
            let now = (action.targetFrame?.value(forKey: "request") as? URLRequest)?.url
            if let now, isMINDSPage(now), let url = action.request.url, !isMINDSPage(url),
               ["https", "http"].contains(url.scheme?.lowercased() ?? "") {
                UIApplication.shared.open(url)
                decisionHandler(.cancel)
                return
            }
            decisionHandler(.allow)
            return
        }
        guard let url = action.request.url else {
            decisionHandler(.cancel)
            return
        }
        if isMINDSPage(url) {
            decisionHandler(.allow)
        } else {
            if ["https", "http"].contains(url.scheme?.lowercased() ?? "") {
                UIApplication.shared.open(url)
            }
            decisionHandler(.cancel)
        }
    }

    // target=_blank must not create an ungoverned second WKWebView.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction,
                 windowFeatures: WKWindowFeatures) -> WKWebView? {
        guard let url = action.request.url else { return nil }
        if isMINDSPage(url) {
            webView.load(URLRequest(url: url))
        } else if ["https", "http"].contains(url.scheme?.lowercased() ?? "") {
            UIApplication.shared.open(url)
        }
        return nil
    }

    func clearForLogout() async {
        made?.stopLoading()
        made?.loadHTMLString("", baseURL: nil)
        // This data store belongs to the embedded browser of this account, not Safari
        // and not the other account. Purge cookies, local storage and cached credentials.
        let store = made?.configuration.websiteDataStore ?? dataStore
        await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
            store.removeData(
                ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(),
                modifiedSince: .distantPast
            ) { continuation.resume() }
        }
        started = false
    }
}

// The answer to a page's question reaches it exactly once. A box that vanishes without one counts as «Cancel»;
// otherwise the page would wait for ever.
@MainActor
private final class PageAnswer {
    private var waiting: CheckedContinuation<String?, Never>?

    init(_ waiting: CheckedContinuation<String?, Never>) { self.waiting = waiting }

    func give(_ text: String?) {
        waiting?.resume(returning: text)
        waiting = nil
    }

    deinit { waiting?.resume(returning: nil) }
}

@MainActor
private final class Seen { var yes = false }

// Hosts the one shared web view in whichever tab is showing it. A UIView has a
// single parent, so the active tab takes it over; the page keeps its state.
struct WebTabView: UIViewRepresentable {
    let session: MINDSWebPortalSession
    let active: Bool

    func makeUIView(context: Context) -> UIView {
        let container = UIView()
        container.backgroundColor = .systemBackground
        return container
    }

    func updateUIView(_ container: UIView, context: Context) {
        guard active else { return }
        let web = session.webView
        if web.superview !== container {
            web.removeFromSuperview()
            web.frame = container.bounds
            web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            container.addSubview(web)
        }
        session.openIfNeeded()
    }
}
