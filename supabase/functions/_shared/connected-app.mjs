/* A connected app (an OAuth client such as an MCP connector) signs in for the person and receives its own access token, which names the
 * app in the claim `client_id`. It works through its connector; the assistant's functions belong to the person in front of the app or page.
 * The gateway verifies the signature before the function runs (verify_jwt), so reading the payload is enough here. */
export function connectedApp(source) {
  try {
    const header = typeof source === "string" ? source : source?.headers?.get("Authorization") || "";
    const part = header.replace(/^Bearer\s+/i, "").trim().split(".")[1];
    if (!part) return null;
    const bytes = Uint8Array.from(atob(part.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
    const id = JSON.parse(new TextDecoder().decode(bytes))?.client_id;
    return typeof id === "string" && id ? id : null;
  } catch { return null; }
}
