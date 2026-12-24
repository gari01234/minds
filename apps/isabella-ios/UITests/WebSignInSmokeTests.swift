import XCTest

// Reproduces what Gari does on the iPhone: open Window, tap a field and type.
// The app must still be running afterwards. Never asks for a sign-in code:
// no request is sent to MINDS (the backend is also blocked on the runner).
final class WebSignInSmokeTests: XCTestCase {
    override func setUp() {
        continueAfterFailure = false
    }

    func testNativeSignInAcceptsTypingWithoutSendingAnything() throws {
        let app = XCUIApplication()
        app.launch()
        let email = app.textFields["native-login-email"]
        let appeared = email.waitForExistence(timeout: 30)
        print("WINDOW-SMOKE native sign-in appeared: \(appeared), state \(app.state.rawValue)")
        attach(app, "0-native-sign-in")
        XCTAssertTrue(appeared, "The native sign-in did not appear")
        email.tap()
        email.typeText("prueba@example.com")
        sleep(2)
        attach(app, "0b-native-sign-in-typed")
        XCTAssertEqual(app.state, .runningForeground, "Window ended while typing in the native sign-in")
        XCTAssertTrue(app.buttons["Enviar código"].exists)
    }

    func testOpeningWindowAndTypingTheEmailKeepsTheAppRunning() throws {
        let app = XCUIApplication()
        // Debug-only: show the web app without signing in.
        app.launchArguments = ["-WindowUITestWebOnly"]
        app.launch()
        print("WINDOW-SMOKE launched, state \(app.state.rawValue)")

        // Any text input of the web app: the chat composer (or a sign-in field).
        let found = firstWebInput(app, timeout: 60)
        let appeared = found != nil
        let field = found ?? app.webViews.textFields.firstMatch
        print("WINDOW-SMOKE web input appeared: \(appeared), state \(app.state.rawValue)")
        // The field is in the accessibility tree before the page has painted.
        sleep(5)
        attach(app, "1-after-launch")
        XCTAssertEqual(app.state, .runningForeground, "Window ended before the sign-in appeared")
        XCTAssertTrue(appeared, "No text input of the web app appeared")

        field.tap()
        sleep(3)
        print("WINDOW-SMOKE after tapping the field, state \(app.state.rawValue)")
        attach(app, "2-after-tap")
        XCTAssertEqual(app.state, .runningForeground, "Window ended when the e-mail field took focus")

        field.typeText("prueba@example.com")
        sleep(5)
        print("WINDOW-SMOKE after typing, state \(app.state.rawValue)")
        attach(app, "3-after-typing")
        XCTAssertEqual(app.state, .runningForeground, "Window ended while typing the e-mail")

        // Leave the app idle a little longer: a crash on a timer would show here.
        sleep(20)
        print("WINDOW-SMOKE after 20 s idle, state \(app.state.rawValue)")
        XCTAssertEqual(app.state, .runningForeground, "Window ended while idle")
    }

    func testTabsMoveTheSharedWebPageToEveryTab() throws {
        let app = XCUIApplication()
        app.launchArguments = ["-WindowUITestWebOnly"]
        app.launch()
        let composer = firstWebInput(app, timeout: 60)
        XCTAssertNotNil(composer, "The chat did not load")
        sleep(3)
        attach(app, "t1-chat")
        let bar = app.tabBars.firstMatch
        XCTAssertTrue(bar.waitForExistence(timeout: 10), "No tab bar")
        // Build 14 drew the page under the tab bar and hid the composer.
        if let composer {
            XCTAssertLessThanOrEqual(composer.frame.maxY, bar.frame.minY + 1, "The chat composer is hidden by the tab bar")
        }
        for name in ["Chat", "Ahora", "Tiempo", "Work", "Bandeja"] {
            XCTAssertTrue(bar.buttons[name].exists, "Missing tab " + name)
        }
        bar.buttons["Tiempo"].tap()
        sleep(4)
        attach(app, "t2-tiempo")
        XCTAssertEqual(app.state, .runningForeground)
        XCTAssertTrue(app.webViews.firstMatch.exists, "Tiempo shows the web page")
        bar.buttons["Work"].tap()
        sleep(4)
        attach(app, "t3-work")
        // Ahora and the Bandeja are the web sections too, the same as on the desktop.
        bar.buttons["Bandeja"].tap()
        XCTAssertTrue(app.webViews.staticTexts["Bandeja"].waitForExistence(timeout: 15), "The web Bandeja")
        sleep(2)
        attach(app, "t4-bandeja")
        let ideas = app.webViews.buttons["Ideas"]
        if ideas.waitForExistence(timeout: 5) {
            ideas.tap()
            sleep(3)
            attach(app, "t5-bandeja-ideas")
        }
        bar.buttons["Ahora"].tap()
        XCTAssertTrue(app.webViews.staticTexts["Ahora"].waitForExistence(timeout: 15), "The web Ahora")
        sleep(2)
        attach(app, "t6-ahora")
        bar.buttons["Chat"].tap()
        XCTAssertNotNil(firstWebInput(app, timeout: 20), "Back in Chat, the page is there again")
        attach(app, "t7-chat-again")
        print("WINDOW-SMOKE tabs done, state \(app.state.rawValue)")
        XCTAssertEqual(app.state, .runningForeground)
    }

    // The second account (TBA Office): its own sign-in with e-mail and password. Nothing is sent.
    // "Zu Persönlich wechseln" goes back to Window's own sign-in.
    func testOfficeAccountShowsItsOwnSignInAndSwitchesBack() throws {
        let app = XCUIApplication()
        app.launchArguments = ["-WindowUITestOffice"]
        app.launch()
        let email = app.textFields["office-login-email"]
        let appeared = email.waitForExistence(timeout: 30)
        print("WINDOW-SMOKE office sign-in appeared: \(appeared), state \(app.state.rawValue)")
        attach(app, "o1-office-sign-in")
        XCTAssertTrue(appeared, "The office sign-in did not appear")
        XCTAssertTrue(app.secureTextFields["office-login-password"].exists, "No password field")
        XCTAssertFalse(app.buttons["office-login-submit"].isEnabled, "Anmelden is enabled without e-mail and password")
        email.tap()
        email.typeText("prueba@example.com")
        sleep(1)
        attach(app, "o2-office-typed")
        XCTAssertEqual(app.state, .runningForeground, "Window ended while typing in the office sign-in")
        app.buttons["switch-to-personal"].tap()
        let personal = app.textFields["native-login-email"]
        XCTAssertTrue(personal.waitForExistence(timeout: 10), "Back in Persönlich, Window's sign-in")
        XCTAssertTrue(app.buttons["switch-to-office"].exists, "Persönlich offers the office account")
        attach(app, "o3-back-to-personal")
    }

    // What a page asks of its browser: a question, a name, a message, a file to save.
    // The page is a small one of our own (debug builds only); nothing is sent anywhere.
    func testAPageCanAskAndSaveAFile() throws {
        let app = XCUIApplication()
        app.launchArguments = ["-WindowUITestWebOnly", "-WindowUITestPageAsks"]
        app.launch()
        let page = app.webViews
        let ask = page.buttons["Ask"]
        XCTAssertTrue(ask.waitForExistence(timeout: 60), "The page did not appear")

        ask.tap()
        let yes = app.alerts.buttons["OK"]
        let asked = yes.waitForExistence(timeout: 10)
        print("WINDOW-SMOKE question shown: \(asked), page says: \(status(app))")
        attach(app, "q1-question")
        XCTAssertTrue(asked, "confirm() shows nothing")
        XCTAssertTrue(app.alerts.staticTexts["Delete this task?"].exists, "The question itself")
        yes.tap()
        XCTAssertTrue(page.staticTexts["asked: true"].waitForExistence(timeout: 10), "OK did not reach the page")
        ask.tap()
        let no = app.alerts.buttons["Cancelar"]
        XCTAssertTrue(no.waitForExistence(timeout: 10), "No way to cancel")
        no.tap()
        XCTAssertTrue(page.staticTexts["asked: false"].waitForExistence(timeout: 10), "Cancel did not reach the page")

        page.buttons["Name"].tap()
        let field = app.alerts.textFields.firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 10), "prompt() shows nothing")
        field.tap()
        field.typeText(" 2")
        attach(app, "q2-name")
        app.alerts.buttons["OK"].tap()
        let typed = page.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'named: ' AND label CONTAINS ' 2'")).firstMatch
        XCTAssertTrue(typed.waitForExistence(timeout: 10), "The typed name did not reach the page: \(status(app))")

        page.buttons["Tell"].tap()
        XCTAssertTrue(app.alerts.staticTexts["Saved."].waitForExistence(timeout: 10), "alert() shows nothing")
        app.alerts.buttons["OK"].tap()
        XCTAssertTrue(page.staticTexts["told"].waitForExistence(timeout: 10))

        page.buttons["Twice"].tap()
        XCTAssertTrue(app.alerts.staticTexts["First?"].waitForExistence(timeout: 10), "The first of two questions")
        app.alerts.buttons["OK"].tap()
        XCTAssertTrue(app.alerts.staticTexts["Second?"].waitForExistence(timeout: 10), "A question right after another one is lost")
        app.alerts.buttons["Cancelar"].tap()
        XCTAssertTrue(page.staticTexts["twice: true false"].waitForExistence(timeout: 10), "Two answers: \(status(app))")

        page.buttons["Save"].tap()
        // The share sheet names the file.
        let offered = named("probe-list", in: app).waitForExistence(timeout: 30)
        print("WINDOW-SMOKE file offered: \(offered), page says: \(status(app))")
        attach(app, "q3-file")
        if !offered { tree(app) }
        XCTAssertTrue(offered, "The saved file is not offered")
        // The second file comes while the sheet of the first is open: it is offered next.
        XCTAssertTrue(page.staticTexts["clicked twice"].waitForExistence(timeout: 40), "The page did not save twice")
        sleep(2)
        closeSheet(app, showing: "probe-list")
        let followed = named("probe-letter", in: app).waitForExistence(timeout: 20)
        print("WINDOW-SMOKE second file offered: \(followed), page says: \(status(app))")
        attach(app, "q4-second-file")
        if followed { closeSheet(app, showing: "probe-letter") }
        // And the same button works again.
        page.buttons["Save"].tap()
        let again = named("probe-list", in: app).waitForExistence(timeout: 30)
        print("WINDOW-SMOKE file offered again: \(again)")
        attach(app, "q5-again")
        if !again || !followed { tree(app) }
        XCTAssertTrue(again, "After one sheet no other one comes")
        XCTAssertTrue(followed, "The second file is lost behind the first sheet")
        XCTAssertEqual(app.state, .runningForeground)
    }

    private func named(_ part: String, in app: XCUIApplication) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", part)).firstMatch
    }

    // On the phone the share sheet has no button to close it: a touch outside, or a pull downwards.
    private func closeSheet(_ app: XCUIApplication, showing file: String) {
        func at(_ y: Double) -> XCUICoordinate { app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: y)) }
        let first = named(file, in: app)
        let close = app.buttons["Close"].firstMatch
        if close.exists { close.tap(); sleep(2) }
        if first.exists { at(0.3).tap(); sleep(2) }
        if first.exists { at(0.6).press(forDuration: 0.1, thenDragTo: at(0.98)); sleep(2) }
        print("WINDOW-SMOKE sheet of \(file) closed: \(!first.exists)")
    }

    private func tree(_ app: XCUIApplication) {
        print("WINDOW-SMOKE tree " + String(app.debugDescription.prefix(6000)).replacingOccurrences(of: "\n", with: " | "))
    }

    private func status(_ app: XCUIApplication) -> String {
        let l = app.webViews.staticTexts.allElementsBoundByIndex.map(\.label)
        return l.last ?? "?"
    }

    private func firstWebInput(_ app: XCUIApplication, timeout: TimeInterval) -> XCUIElement? {
        let deadline = Date().addingTimeInterval(timeout)
        repeat {
            // The chat composer first; only a field the finger can actually reach.
            let area = app.webViews.textViews.firstMatch
            if area.exists && area.isHittable { return area }
            let field = app.webViews.textFields.firstMatch
            if field.exists && field.isHittable { return field }
            sleep(1)
        } while Date() < deadline
        return nil
    }

    private func attach(_ app: XCUIApplication, _ name: String) {
        guard app.state == .runningForeground else { return }
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
