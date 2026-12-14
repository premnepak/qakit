# Permissions

QAKit requests the following Chrome permissions. Each is used solely for the corresponding feature. This document is the canonical source for Web Store review submissions.

## Summary

| Permission | Used for |
|---|---|
| `activeTab` | Reading active tab content for inspection / capture |
| `scripting` | Injecting local extension scripts into the active tab |
| `storage` | Persisting user settings and rules locally |
| `tabs` | Identifying active tab, capturing visible area, opening tool tabs |
| `cookies` | Cookie Manager and Page Audit cookie security checks |
| `debugger` | Geolocation Override via Chrome DevTools Protocol (`Emulation.setGeolocationOverride`) |
| `downloads` | Saving captured screenshots and annotated images to disk |
| `userScripts` | Registering user-authored Insert Scripts rules in the page's MAIN world |
| `declarativeNetRequest` | Network Mock and Headers Modifier features |
| `declarativeNetRequestWithHostAccess` | Network Mock + Headers Modifier across user-chosen domains |
| `declarativeNetRequestFeedback` | Attributing matched Declarative Net Request rules in the Network Intercept Log |
| `windows` | Focusing active windows and opening Responsive Preview windows |
| `contextMenus` | Right-click shortcuts |
| `<all_urls>` host permission | Working on any site the user is testing |

## Detailed justifications (paste into Web Store submission)

### `activeTab`
> Required to read the DOM, CSS, and content of the page the user is actively testing. Used by Element Inspector, Spacing Inspector, Page Metadata, Page Audit, and screenshot capture. Only accesses the tab the user has open — never background tabs.

### `contextMenus`
> Adds QAKit shortcuts to the browser right-click menu so users can quickly trigger Element Inspector, Region Screenshot, Full Page Screenshot, and Element Capture directly from the page without opening the popup.

### `cookies`
> Required for the Cookie Manager feature, which lets users view, edit, and delete cookies for the domain they are testing. Only reads cookies for the active tab's domain. No cookies are transmitted externally.

### `debugger`
> Used when the user applies a Geolocation Override. Uses Chrome DevTools Protocol (`Emulation.setGeolocationOverride`) to spoof `navigator.geolocation` on the active tab while testing, and detaches when cleared.

### `downloads`
> Used when the user saves a screenshot, annotated image, or exported file to disk (`chrome.downloads.download` with `saveAs`).

### `declarativeNetRequest`
> Required for the Network Mock feature, which lets users create rules to intercept HTTP requests and return custom responses (mock JSON, status codes, redirects, or blocks). Rules are user-defined and stored locally.

### `declarativeNetRequestWithHostAccess`
> Required alongside `declarativeNetRequest` so that Network Mock and Headers Modifier rules can match requests on any domain the user chooses to test. Rules only apply to URLs matching the user's configured patterns.

### `declarativeNetRequestFeedback`
> Required so QAKit can attribute matched `declarativeNetRequest` rules (Redirect, Replace String, Query Param, Modify Headers, User-Agent, and Block) in the local Network Intercept Log and update rule hit counts. No matched request data leaves the user's device.

### Host permission (`<all_urls>`)
> QAKit is a general-purpose QA tool that must work on any website the user is testing. Host permission is required so that content scripts, inspection tools, screenshot capture, analytics monitoring, and network mocking function on all domains. Users can restrict which domains QAKit activates on via Settings → Allowed Domains.

### Remote code use
> QAKit's implementation and dependencies are bundled in the extension package. The optional Insert Scripts tool separately lets users author code or explicitly choose HTTP(S) JavaScript/CSS source URLs for their own testing rules. URL resources load directly into matching pages, subject to page security policies; QAKit does not supply remote script endpoints. This user-directed capability must be disclosed when completing store review declarations; it is not a blanket claim of store approval.

### `userScripts`
> Registers user-authored Insert Scripts custom code and local URL-loading helper in the page's MAIN world. Chrome may also require enabling Allow User Scripts in the extension's details. User-configured source URLs can make network requests and run code with access to the matching page; users should only configure sources they trust.

### `scripting`
> Required to inject QAKit's local inspection and capture scripts into the active tab when the user activates a tool. Scripts injected include: Element Inspector, Spacing Inspector, analytics event interceptor, console error capture shim, geolocation override, and screenshot region selector. All scripts are bundled locally in the extension — none are fetched remotely.

### `storage`
> Required to save user settings, Network Mock rules, Headers Modifier rules, Environment Marker configurations, Page Audit history, and analytics search filters locally using `chrome.storage.local`. No data is synced or transmitted externally.

### `tabs`
> Required to identify the active tab's URL (for domain filtering and Page Audit), capture the visible tab area for screenshots (`chrome.tabs.captureVisibleTab`), and open JSON Viewer, Text Compare, and Help in new browser tabs.

### `windows`
> Used to focus the target browser window when opening tools or switching tabs, and to open Responsive Preview windows at specific viewport dimensions.

## Single purpose statement

> QAKit is a QA and developer toolkit that provides inspection, screenshot capture, analytics monitoring, network request mocking, page auditing, and session management tools for testing web applications.

## Data usage certification

QAKit's data handling complies with Chrome Web Store developer programme policies:

- ✅ No user data is collected or transmitted
- ✅ No data is sold or transferred to third parties
- ✅ No data is used for purposes unrelated to the extension's single purpose
- ✅ All data accessed (cookies, storage, page content) stays on the user's device
- ✅ No provider-selected remote implementation code; user-configured Insert Scripts sources are an explicit opt-in exception

## Network requests made by the extension

The only outbound network requests QAKit makes on the user's behalf:

- **HEAD requests during Page Audit** — to URLs found on the page being audited, for broken-link detection. These go directly from the browser to the destination URLs; QAKit does not relay or log them.
- **User-configured Insert Scripts sources** — matching pages can load JavaScript/CSS from HTTP(S) URLs explicitly entered by the user. Source servers receive normal browser request information, potentially including cookies and referrers. User-authored or URL-loaded scripts can access and transmit page data according to their own behavior. QAKit does not relay these resources or add analytics.
- **No telemetry or analytics endpoints.** No provider update pings beyond what the Chrome Web Store performs for all extensions.
