# Changelog

All notable changes to QAKit will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---


## [2.1.0] — 2026-12-13

### Added
- **Home Workspace Banner & Network Rules Quick-Jump** — added a Workspace banner on the Home panel and a hover popover on the **Network Rules** tile with sub-tiles to jump directly to specific rule types.
- **Context Menu Selection Handoff** — right-click selected text on any web page to send it straight into **JSON Viewer** or **Text Compare**; **Capture Element** now captures the right-clicked element directly when available, and page-only context menu actions are scoped to `http(s)://` pages with OS-appropriate shortcut labels (`⌘⇧` on macOS).
- **Network Rules Workspace Submenu** — moved the 10 Network Rules types into a collapsible Workspace submenu with unified rule subpages, one-click presets, a **Test URL** matcher, inline editing, and collapsible **Existing Rules**.
- **Time & Epoch Submenu** — separated **World Clock** and **Epoch & Timezone** into dedicated Workspace submenu subpages and included them in Workspace search.
- **JSON Viewer (Data tab)** — added **Find / Search** (`Ctrl+F`, match count, `Aa` match case, `↑`/`↓` navigation, and syntax-safe highlight overlay) plus live syntax coloring on valid JSON edits.
- **Text Compare** — added **Find / Search** across both panes (`Ctrl+F`, match count, `Aa` match case, `↑`/`↓` navigation) and a persisted **Word wrap** toggle.
- **Console Errors** — added severity-level filtering, search, and improved panel layout and controls.
- **Page Audit** — added a streaming local AI summary button.
- **Encoder / Decoder Workbench** — added HTML entities, JSON/Unicode escape, Hex/Binary converters, SHA-256/HMAC-SHA256 hash generation, and JWT HMAC verification.
- **Analytics** — added a persisted **All Tabs** filter toggle, syntax-highlighted nested JSON payload rendering, and confirmation dialogs for Analytics settings.
- **Page Metadata & Page Audit** — added metadata validation checks with SERP/Open Graph previews, expanded Page Audit checks, and viewport rotation, custom viewports, and reset controls.
- **Workspace Storage** — added Local/Session Storage submenu navigation, inline JSON formatting, raw value copying, and Clear All confirmation.

### Changed
- **Live Theme Sync & Design Tokens** — added shared `tokens.css` and `theme-sync.js` for live light/dark theme synchronization across popup and standalone pages, plus `color-scheme` meta tags and dark-mode contrast refinements.
- **Popup Performance & Navigation** — lazy-loaded popup tool scripts on demand, removed the unused recording toggle, and updated **JSON Viewer** / **Text Compare** Home tiles to open in Workspace.
- **Permissions & Welcome Page** — moved `userScripts` to upfront extension permissions and refreshed the Welcome page layout.
- **Workspace UI & Accessibility** — refreshed the Workspace hero, target tab selector, target URL formatting, and version badge; added inline header icons on Console, Time, Audit, and Page Tools; and improved modal focus behavior and focus-visible states.
- **JSON Viewer** — unified UI with `tokens.css` (full dark-mode support), converted mode tabs to keyboard-accessible `role="tab"` buttons, combined **Expand all / Collapse all** into a single context-aware toggle, and redesigned the Tree View detail panel with a dynamic auto-sizing **Name** column and compact SVG copy buttons.
- **Text Compare** — unified UI with `tokens.css` (full dark-mode diff palettes), auto-sized line-number gutters, and improved action-column scroll sync.
- **Markup Editor** — refreshed editor styling and updated **Fit** mode to scale screenshots to the markup screen width without horizontal overflow.
- **UI & UX Polish** — redesigned the Cookie Manager, refreshed the Page Audit dashboard, and added URL pattern validation, delete/reset confirmation modals, and geolocation quick-city chip syncing.

### Fixed
- **Cookie Manager, Clipboard & Base64** — improved subdomain cookie retrieval and domain matching, added clipboard fallback/error feedback on copy actions, improved Base64 decoding compatibility, and added clearer `userScripts` access error handling.
- **Workspace Subtab & Panel Switching** — fixed subtab bar visibility in Workspace and refreshed target data when switching tabs or panels.
- **JSON Viewer** — fixed Expand All throwing on `const treeExpanded` reassignment and preserved SVG icons on Copy buttons.
- **Text Compare** — fixed **Prev / Next** change navigation to reset between diffs, scroll both panes without smooth-scroll fighting, flash target lines, and move the textarea cursor to the changed line.

---

## [2.0.0] — 2026-12-04

### Added
- **QAKit Workspace** — open a full-tab workspace with navigation for tools and documentation, and select the web tab for page-specific tools.
- **Element and Spacing Inspectors** — drag either floating panel by its title bar, pinned or unpinned, to uncover page elements. The chosen position stays within the viewport and is retained until the inspector exits.
- **Encoder / Decoder** — open JWT, URL, and Base64 tools in the larger workspace.
- **Network Rules** — add subpages for URL rewrites, request/response body changes, local API responses, headers, User-Agent, Insert Scripts, request cancellation, and capped request delays. Insert Scripts requests the optional User Scripts permission only when used.
- **User-Agent rules** — choose example device or browser presets, or enter a custom request header.
- **Insert Scripts editor** — compose JavaScript/CSS blocks from custom code or explicitly user-configured HTTP(S) URLs, with relative URL support, per-block insertion timing, example placeholders, copy, pretty print, expand/collapse, removal, and character counts. URL blocks show a read-only tag preview and load in order within each insertion phase, subject to page security policies.

### Changed
- **Extension Popup UI** — aligned popup tool panels (`Page Tools`, `Page Audit`, `Analytics`, `Cookies`, `Storage`, `Environment Marker`, `Geolocation`, `Network Mock`, `Headers`, `Settings`, and `Network Rules`) with the workspace visual redesign (card layouts, SVG icon badges, pill counters, dashed screenshot stage, and compact `420×600` spacing) while keeping multi-column workspace grids single-column in the popup.
- **Storage panel** — updated the popup panel header from `Local Storage` to `Storage` to match the home tile, tab bar, and workspace header.
- **Network Rules layout** — compact shared form spacing and the resizable Description field, use more workspace width, and wrap sidebar labels without horizontal overflow.
- **QAKit Workspace** — refreshed the full-tab layout with searchable navigation, an icon-labelled home directory, QAKit branding, header links, and roomier embedded panels. Compact popup launchers open the workspace directly to Network Rules or the selected encoder.
- **Network Rules** — keep the popup composer compact and use the workspace for full rule-specific subpages, with the shared rules manager available below the editor.

### Fixed
- **Storage (Extension Popup)** — restored visibility of the **Local Storage / Session Storage** sub-tab switcher (`#lsTypeLocal` / `#lsTypeSession`) in popup mode, which had been hidden inside `.pt-ws-only`.
- **QAKit Workspace** — embedded panels no longer inherit the popup slide-in animation, keeping Network Rules navigation immediately accessible on narrow screens.

### Acknowledgments
- Thank you to **Jackson Ho** and **Mouy Loeung** for their feedback and encouragement.

---

## [1.1.1] — 2026-11-29

### Fixed
- **Net Rules** — the creation form and existing-rule controls/list now share a scrollable area, so rule details and actions remain reachable in the fixed-height popup, including with advanced options expanded.
- **Net Rules help** — corrected outdated guidance that described block and redirect rules as unavailable.
- **Net Rules initialization** — concurrent first-time reads and writes no longer overwrite newly created rules during migration.

### Changed
- The panel title now uses **Network Rules** instead of Unified Rules.

### Quality
- **Playwright test architecture** — added reusable page objects for popup panels and standalone tools, a shared base page and page-object fixture factory, plus example tests and migration documentation.
- **Net Rules** — verify block and redirect behavior against real local requests, including editing, rule controls, and import/export.

---


## [1.1.0] — 2026-11-26

### Added
- **Cookie Manager** — add a cookie for the current site by entering its name, value, domain, and path.
- **Local and Session Storage** — add a key and value to the currently selected storage type directly from the Storage panel.
- **Network Rules System (Phase 1 foundation)** — a new centralized **Net Rules** panel consolidates HTTP rule management. Rules have a unified schema with id, priority, groupId, source patterns, and actions. Types include `mock-response`, `modify-header`, `cancel-request`, and `redirect`. Rules can be organized into groups, toggled individually or in bulk, filtered by type/pattern, and imported/exported in a standard pack format (`qakit-network-rules`). Legacy Network Mock and Headers rules automatically migrate. The API is exposed at `window.qakitNetworkRulesApi` for scripting and future UI integrations.
- **Headers Modifier — Request/Response targeting** — the Headers Modifier now supports targeting response headers (or both request+response) in addition to request headers, with a new **Target** dropdown (`Request` / `Response` / `Req+Res`). Integrated with the unified rules system.
- **Network Mock — unified rules integration** — legacy mock rules are automatically migrated to the unified system, with consistent priority/grouping and import/export.

### Fixed
- Page Audit separates inconclusive link checks from broken links and improves input-label and contrast guidance.
- JSON Viewer correctly navigates keys containing path punctuation or special characters.
- Full-page capture restores the original scroll position when capture fails.
- Network Mock supports common XHR event listeners and response types consistently after injection and page reload.

### Quality
- **Rules panel test coverage** — a comprehensive new Playwright test suite (`rules-panel.spec.js`) covers rule creation, duplication, selection, bulk operations, filtering, sorting, group management, import/export, and filter persistence.

---


## [1.0.6] — 2026-07-22

### Added
- **Adobe DataLayer capture** — the Analytics tool now intercepts `window.adobeDataLayer` (Adobe Client Data Layer / ACDL) events, shown under the new **Adobe DataLayer** category. Hooks ACDL the supported way — pushing a registration function so the catch-all `adobeDataLayer:event` listener is attached before events fire — which correctly handles ACDL deleting event items from the array after dispatch. The interceptor is now also injected early (at document load, not just `complete`) so page-load events (e.g. `page loaded`, `cmp:show`) are captured. Toggle it via Settings → Analytics Providers → **Adobe DataLayer (ACDL)**.
- **Session Storage** in the Storage tool — the Storage panel now has **Local Storage / Session Storage** tabs so you can browse, search, edit, and delete `sessionStorage` keys for the current origin, with the same UI as Local Storage.
- **Session Storage Keys** setting — an optional comma-separated filter (Settings → Session Storage Keys) that limits the Session Storage tab to specific keys. Leave blank to show all keys, mirroring the existing Local Storage Keys filter.

### Fixed
- **Analytics tab intermittently showing 0 events** — on a cold Chrome service-worker wake, the popup's event fetch (`GET_EVENTS`) responded before the worker finished restoring persisted events from `chrome.storage.local`, returning an empty list even though events existed. The fetch now awaits initialization before responding, and the restore no longer clobbers events captured while it was loading.
- **JSON Viewer — Tree View not scrolling** — with large JSON, the Tree View tab clipped its content and showed no scrollbar. Root cause: switching to Tree mode cleared the pane's inline `display` (set it to `''`) instead of `flex`, so the `<section>` fell back to `display:block` and its `flex-direction:column` layout was ignored, collapsing the flex height chain that gives `.qd-tree-content` its `overflow:auto` scroll region. Fixed by setting the active pane to `display:flex` in both modes.

### Acknowledgments
- Thank you to **Jirong Han, Geoff Fry, Dev Kunwar, Manasa Esrapu, Hayley Schwartz, Yousef Leblanc, Naveen Saha, Ripon Das, Stacy Huerta, Harry Buckley, Bradford Ramos, Herman Chung, and Terry Lee** for the feedback that drove this release — the Adobe DataLayer support, the Session Storage tool, the Analytics reliability fix, and the JSON Viewer scroll fix all came from user reports and suggestions.

---


## [1.0.5] — 2026-06-09

### Changed
- Version bump to **1.0.5** across extension manifests, package metadata, and user-facing pages.
- Updated help/release-policy surfaces (`help.html`, `privacy-policy.html`, `welcome.html`, `changelog.html`) to reflect the new release version.
- Updated README release references and release-status text to 1.0.5.

---


## [1.0.4] — 2026-05-10

This is the quality-verified follow-up to 1.0.2/1.0.3. Every feature has been retested end-to-end against the published extension, and a comprehensive automated regression suite has been built to protect all future releases. As advocates of quality engineering, our commitment is to ship software you can rely on.

### Fixed
- **Markup editor — "Screenshot not found" error** — the "✎ Markup" button was silently failing after the popup was closed and reopened. Root cause: the screenshot dataURL was held in an in-memory Map on the service worker, which Chrome wiped whenever the SW was terminated between taking the screenshot and the Markup tab loading. Fixed by switching to `chrome.storage.session`, which persists reliably for the lifetime of the browser session regardless of service worker restarts.

### Quality
- **Full regression test suite** — a comprehensive end-to-end test suite covering the entire extension has been built and validated alongside this release. Every future update will be run against it before shipping.
- **Complete re-verification of 1.0.2 features** — all features introduced in 1.0.2 were retested against the published extension before this release. Where 1.0.3 was a straight resubmission, 1.0.4 is the version we're confident in.

### Changed
- Various small polish improvements across the extension based on findings from the regression pass.

---

## [1.0.3] — 2026-05-09

Shortly after 1.0.2 went live on the Chrome Web Store, issues were identified that required the release to be pulled. 1.0.3 is the clean resubmission — same features as 1.0.2, no code changes. The underlying issues are addressed fully in 1.0.4.

---

## [1.0.2] — 2026-05-07

### Added
- **Markup Annotation Editor** — every screenshot toast now includes a **✎ Markup** button. Clicking it opens the captured image in a full-screen, canvas-based annotation editor in a new tab. Available tools: freehand pen, rectangle, arrow, highlight (semi-transparent marker), blur/redact (Gaussian blur at size 1–10; mosaic pixelation at size 11–20), numbered step markers (auto-increment), text labels, select/move/resize, and crop. Includes undo/redo, copy to clipboard, and Save (always triggers the OS Save-As dialog).

### Fixed
- **Keyboard shortcuts corrected** — Region Screenshot is now `Ctrl+Shift+Z` / `Cmd+Shift+Z`; Full Page Screenshot is now `Ctrl+Shift+F` / `Cmd+Shift+F`. Both shortcuts are now registered as default keys in the manifest (previously they were unset, requiring users to configure them manually). Context menu labels, tile hints, and the settings keyboard-reference table are all updated to match.
- **Ruler — multi-line persistent measurements** — a second click now _locks_ the current measurement as a permanent teal line on screen (with endpoint dots and a distance label). You can continue drawing a new measurement immediately. All locked lines stay visible until you press Esc, so you can accumulate several measurements side-by-side.
- **Screenshot Save button always shows Save-As dialog** — the ⬇ Save button in all screenshot toasts now routes through `chrome.downloads.download({ saveAs: true })`, so the OS file-picker always appears regardless of Chrome's global "Ask where to save" preference. Previously the button used a silent anchor-click download.
- **Time & Epoch — World Clock sub-tab active on first load** — opening the Time panel no longer leaves the World Clock sub-tab unselected. The bug was caused by `initSubTabs` in `popup.js` matching Page Audit's same-class buttons, which set `data-sub` to `undefined` and hid all sub-panels. Fixed by removing the duplicate call and relying on `time.js`'s own scoped initialisation.

### Changed
- **Element Inspector — Best Locators switcher** redesigned: each button now shows an inline SVG framework icon (CSS, XPath, Playwright, Cypress) with a distinct active colour per framework (green / yellow / blue / purple). Tooltips show the full framework name instead of the abbreviated "PW" / "Cy" labels.
- **Element Inspector — badge footer hint** rewritten to spell out the gestures clearly: "⎘ copy · Click to pin 📌 · Esc to unpin / exit · Alt/⌥-click to drill in · click crumb above".

---

## [1.0.1] — 2026-05-01

### Added
- Playwright end-to-end tests for popup and inspector (`tests/`)

### Changed
- Spacing Inspector now displays gap distance (in px) between hovered element and its sibling neighbours

---

## [1.0.0] — 2026-04-29 — Web Store submission

First public release, ready for Chrome Web Store submission.

### Added
- Privacy policy (`privacy-policy.html`) with full permission justifications
- Help guide (`help.html`) — 13 sections, ~3,900 words covering every feature
- Web Store promotional assets (440×280 small tile, 1400×560 marquee, 1280×800 screenshot)
- Console noise filter — silently drops 3 known harmless page-script warnings
- Page Audit history persistence (last 10 runs per URL)

### Fixed
- **Issue 64** — Page Audit was completely broken on Run; restored from working v0.0.27 implementation
- **Issue 69a** — Theme pill buttons were unclickable after settings panel re-open (handlers now wired inside `renderSettingsPanel()`)
- **Issue 69b** — Save Settings was silently failing due to dead DOM read of removed Visible Tabs section
- **Issue 70** — Full Page screenshot now closes popup immediately and runs capture+stitch+toast in background, matching Region/Element flow
- **Issue 71** — Annotate / Region / Full Page / Element tile actions now persist Home so reopening lands on Home
- **Issue 72a** — Cookie Manager Expand/Collapse all toggle was a no-op; rebuilt cards with collapsible `.ck-details` section
- **Issue 72b** — Local Storage Expand all required manual first click; now triggers lazy body render via `header.click()`
- **Issue 73** — Environment Marker ribbon was invisible; restored using GitHub-style positioning (`top:30px; right:-40px; transform:rotate(45deg)`)
- **Issue 75** — Element Inspector green border persisted on screen after Esc when switching modes; fixed race condition between `mousemove` rAF callback and deactivation
- **Issue 76** — Screenshot keyboard shortcuts were not firing due to Chrome conflicts; default keys removed (users configure at `chrome://extensions/shortcuts`)
- **Issue 77** — JSON Viewer Tree View was not scrollable; added `min-height: 0` to flex containers
- **Issue 78** — Page Audit History tab was always empty due to missing `urlKey` declaration that silently failed inside try/catch
- **Issue 79** — Removed "Open source transparency" callout from privacy policy
- **Issue 80** — Console Errors panel polluted by 3 harmless page-script warnings; added `NOISE_PATTERNS` filter that preserves all other capture

### Changed
- Description trimmed to 123/132 chars for Web Store listing compliance
- Manifest description rewritten for clearer feature framing

### Reverted
- **Issues 67/68/74** — Removed inspect/spacing/ruler tile-active highlights, smart viewports restore, `deactivateInspectTools()` function, and `window.close()` on inspect tile clicks. These had caused stuck green borders on websites and tiles appearing selected on Home.

### Security & Privacy
- Verified zero remote code execution
- Verified zero telemetry / analytics
- All permission justifications documented in `docs/PERMISSIONS.md`

---

## [0.0.30] — 2026-04-29 (internal)
- Privacy policy comprehensive rewrite
- Help guide v0.0.30 published
- Validation infrastructure tightened

## [0.0.29] — 2026-04-28 (internal)
- First batch of post-v0.0.28 fixes
- Reverts of inspect/spacing/ruler highlights

## [0.0.28] — 2026-04-27 (internal)
- Multiple bug fixes (54-68)
- Theme pill selector introduced

## [0.0.27] — 2026-04-26 (internal)
- Page Audit baseline (later restored as Fix 64)
- Console capture pipeline finalised

## [0.0.16] — 2026-04-23 (internal, first build)
- Initial extension scaffold
- Core tool registry

---

## Version numbering note

Internal pre-release versions (0.0.x) are kept here for historical traceability, but the public release lifecycle starts at **1.0.0**. Future versions will follow [SemVer](https://semver.org/):

- **MAJOR** — breaking UI change or removed feature
- **MINOR** — new feature added
- **PATCH** — bug fix or doc update

[2.0.0]: https://github.com/premnepak/qakit/releases/tag/v2.0.0
[1.1.1]: https://github.com/premnepak/qakit/releases/tag/v1.1.1
[1.1.0]: https://github.com/premnepak/qakit/releases/tag/v1.1.0
[1.0.6]: https://github.com/premnepak/qakit/releases/tag/v1.0.6
[1.0.5]: https://github.com/premnepak/qakit/releases/tag/v1.0.5
[1.0.4]: https://github.com/premnepak/qakit/releases/tag/v1.0.4
[1.0.3]: https://github.com/premnepak/qakit/releases/tag/v1.0.3
[1.0.2]: https://github.com/premnepak/qakit/releases/tag/v1.0.2
[1.0.1]: https://github.com/premnepak/qakit/releases/tag/v1.0.1
[1.0.0]: https://github.com/premnepak/qakit/releases/tag/v1.0.0
