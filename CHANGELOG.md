# Changelog

## 2.2.0

- Follow the request panel tour to record a page action, identify its request among background traffic, apply a delay and verify the result.
- See enabled rules for the current site in the Popup and in the request panel’s Rules tab. A blue toolbar icon indicates enabled traffic changes, and a red REC badge indicates recording.
- Edit, disable or delete a saved rule in the side panel. Setting the same delay again from a captured request opens the existing standalone rule.
- Try an API timeout and restore the response directly in the Playground. With Wireflip installed, repeat the exercise using a real, site-scoped rule.
- Export and review reusable request scenarios and rule groups before enabling them.
- Chrome uses passive network events for recording alone and activates interception when traffic needs modification. Header-only rules continue to use native browser rules.
- Keep existing SDK entry points and rule storage compatible, improve Firefox store discovery and support calling the SDK availability check as a standalone function.

- Website-created drafts open directly in the editor and start disabled. SDK examples show how to handle approval, cancellation and reconnection.

## 2.1.0

Chrome, Firefox and the npm SDK share version 2.1.0 in this coordinated release. See [release notes](release/2.1.0-notes.md) for rollout and upgrade details. Publication is verified separately for each channel.

- Require extension-owned approval for website rule changes; sites can only be trusted manually in the popup, and access to credentials still requires confirmation.
- Add SDK rule enable, disable and delete APIs, plus a compact Website control menu with trust revocation and recent operations.
- Prevent late mutations after older wireflip SDKs stop waiting: untrusted website changes need SDK 2.1.0; older clients receive an immediate upgrade error instead of opening an approval window. Read-only access remains available, and manually trusted sites can continue ordinary operations.
- Keep manually created and older unowned rules under extension control. Manage them in Wireflip → Rules; deleting an old CORS rule lets the website create a newly owned rule after approval. Trust does not transfer existing rule ownership.
- Clearly label rule updates and deletion, and localize credential notices.

- Separate tab session status from persistent rules, including mixed rules that keep browser actions active.
- Organize the inspector into Requests and Rules tabs with a guided first-request workflow.
- Simplify captured-request editing, keep Save visible in short side panels, and stack header inputs.
- Show verification progress, unmatched requests, missing change records and warnings; offer direct rule disable and temporary reset.
- Add manual rule starters and require explicit page/request scopes rather than defaulting to all traffic.
- Keep the popup compact after choosing a pin and hide unsupported HTTP status editing in Firefox.
- Translate the revised workflows into all six supported languages.

- Preserve concurrent rule/settings writes with a single background mutation queue and shared quotas.
- Reconcile tab-scoped DNR rules using full page origins; remove obsolete dynamic rules and stale CORS rules.
- Use matching URL glob semantics across browser engines and the rule tester; validate HTTP headers and actions.
- Route Firefox SDK requests correctly while keeping privileged operations limited to extension pages.
- Preserve damaged/newer local configuration and provide explicit backup export and recovery.
- Fix CORS session requirements in the editor and inspector, root test commands and draft-release packaging.


All notable changes to this project will be documented in this file.

## v1.1.0

### Added
- **Custom Headers Support**: Added `extraHeaders` field to `IRuleItem` interface for custom CORS headers
- **Comprehensive Test Suite**: Added Vitest, Testing Library, and Playwright testing infrastructure
- **Manifest V2 vs V3 Comparison**: Created detailed documentation comparing capabilities and limitations
- **Homepage Limitations Notice**: Added technical limitations notice with link to FAQ

### Enhanced
- **CORS Header Management**: Implemented `mergeHeaders()` function to combine preset and custom headers
- **Website Navigation**: Fixed anchor link functionality and auto-expansion for FAQ sections
- **Test Coverage**: Added unit tests for rules, storage, and React components

### Fixed
- **Test Isolation**: Resolved mock hoisting and module isolation issues
- **Anchor Navigation**: Fixed conflicts between H2 anchors and details element IDs
- **Client-side Routing**: Fixed anchor expansion when navigating between pages

### Documentation
- Enhanced type definitions with JSDoc comments
- Documented Manifest V3 limitations (cannot modify response status codes)
- Improved FAQ structure with proper anchor handling
