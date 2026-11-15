# Scenario candidate acceptance — 2026-11-15

Local, reviewable implementation on the current `main` checkout. No branch/worktree, push, store/npm publication, production fault injection or trading-account action. Existing unrelated `artifacts/` content was retained. Browser plugin/skill was not available; repository Playwright and native Firefox/WebDriver were used. These are this run's results, not historical release results.

## Results

| Check | Observed result |
| --- | --- |
| Extension TypeScript / ESLint | Passed on final source |
| Extension unit/component tests | **299 passed / 35 files**; 51 scenario tests plus native routing/log secrecy, case-sensitive shared engine regressions, and existing coverage |
| SDK tests | **8 passed**; no SDK API/version changes |
| Chrome / Firefox builds | Both production builds and ZIP packaging passed locally; not published |
| Firefox package lint | 0 errors, 0 notices; two existing `tailwind.js` dynamic-innerHTML warnings retained |
| Chrome complete E2E run | **31 passed** (30 existing cases plus the three-package, two-profile scenario journey) |
| Final focused Chrome scenario run | **2 passed**, after final safety/UI changes: the three-package journey plus ordinary-editor exactness and stale-delete rejection |
| Firefox existing native suite | **17 passed** on final successful rerun; one earlier intermittent toolbar/localization timeout is retained in evidence and passed unchanged on focused/full reruns |
| Firefox new native scenario UI suite | **2 passed**: supported delay; unsupported synthetic mock refusal before preview/save |
| Demo | TypeScript, loopback HTTP/Host guards, synthetic canary, actual page state and 390px layout passed |
| Built website | All 9 public routes passed navigation, metadata, internal links, desktop/narrow layout, JS budgets and page-error checks; this run did not repeat Lighthouse |
| Localized scenario panel | Six languages at 390px rendered their translated title and had no dialog horizontal overflow; screenshots captured. Root inspected English/Chinese narrow panels and desktop binding preview |
| Independent handoff | A separate receiver used only the files/docs/UI to reproduce slow timeout, pause/recover and delete in a clean profile; see [handoff report](handoff-notes.md) |

The complete Chrome run preceded the last scoped changes to debug-log summaries, concurrent ordinary scenario-group deletion and editor/help text. The affected final paths were then rechecked by all 299 unit/component tests, typecheck/lint, both builds and the two focused native Chrome scenario tests. The final focused test also covers all three exported packages in separate clean sender/receiver profiles. Unaffected complete suites were not repeatedly rerun after each wording change.

## What the browser checks actually prove

- **Stale 200:** exported selected group → reviewed synthetic defaults → actual downloaded file → another clean profile → local binding preview → paused append leaves actual upstream 200 fresh → explicit enable produces HTTP 200 with `updatedAt: 946684800000` and rendered stale state.
- **503 / network failure:** separate requests produce an actual 503 response and a fetch rejection with no HTTP response. They are not conflated with a rule hit or timeout.
- **Slow / recovery:** actual delay exceeds the page's 400 ms AbortController deadline. Stop restores prompt HTTP 200. Two subsequent data responses have advancing timestamps; the page reports recovered with new data.
- A matching peer tab is affected, an unrelated `localhost` origin remains fresh, navigation/reload retains the intended rule, and changed path/query case or extra query content does not match. Existing receiver rules/settings are compared before and after import/delete and remain intact.
- Final ordinary editor test renames an imported rule without losing case-sensitive matching, verifies its exact/local-only help, rejects deletion confirmed against a stale workspace snapshot, then deletes only that group's rules on a fresh confirmation.
- Synthetic canaries placed in source identifiers, arbitrary names, SDK ownership, userinfo/query, redirect targets, header names/values and mock bodies are absent from default export data. Downloaded JSON and captured console output are checked with a separate canary. A routing test forces an arbitrary canary-bearing provider error and verifies scenario payloads, private preview snapshots and that error do not enter logs/responses, including debug logging.
- Malformed/unsupported/oversized data, unknown keys, credential headers, header redirects, document/script resource types, unresolved/widened bindings, UUID collision, duplicate import/name conflict, stale previews, quotas and storage/runtime failure paths are covered by unit tests.

Firefox 159.0/geckodriver 0.37.1: delay reached a real timeout at ~399 ms; stopped response was HTTP 200 in ~16 ms with a new local server hit. Changed path/query case stayed HTTP 200 (~40/23 ms). Unsupported mock showed an alert, disabled preview, no save action, and no workspace mutation. Native test details are in the local `artifacts/scenario-firefox-2026-11-15/README.md`.

## Failures found and resolved, or retained

1. Independent red team found case-insensitive path/query matching and a `Location` header bypass. Scenarios now set an optional flag in the shared matcher (legacy default unchanged), accept exact loopback URLs only, and use narrow safe header/content-type/resource restrictions.
2. Ordinary deletion of a paused imported group could otherwise resume its enabled rules. Scenario provenance now selects atomic deletion of the rules too, with concurrency protection. Normal groups retain their existing behavior.
3. The macOS test fixture used `127.0.0.2`, which is not routed by default here. It now uses a distinct `localhost` origin; no host/network configuration was changed.
4. Chrome 156 transports rejected external-message promises as typed JSON in native `runtime.lastError`. The existing hosted bridge mistook user cancellation for communication failure. A narrow structured-error check now preserves the cancellation; both exact legacy SDK archives and the current SDK/native approval regression passed. No bridge hostname/API/publication changed.
5. Native Firefox initially exited before tests with `Could not find profile folder`. Fresh isolated `MOZ_APP_DATA` / `MOZ_LOCAL_APP_DATA` directories resolved startup (Mozilla bug 2078511). During startup the installed binary changed from 157.0.1 to 159.0, consistent with Firefox applying an already-staged update. No installer, download, updater command or normal-profile read/edit was performed. All successful Firefox results above are explicitly 159.0. Earlier startup and intermittent-toolbar failures remain recorded; they are not passes.
6. Independent handoff found the generic editor's wildcard/case-insensitive help misleading for scenarios. Conditional exact/local help was fixed and is asserted by the final native Chrome editor test.

## Reproduce

Use the repository's existing dependencies and an official Chrome for Testing binary that supports unpacked extensions. No new dependency was added.

```sh
pnpm --filter browser-wireflip exec tsc -p tsconfig.json --noEmit
pnpm --filter browser-wireflip exec eslint src tests
pnpm --filter browser-wireflip exec vitest run
pnpm --filter wireflip test
pnpm --filter demo-server exec tsc --noEmit
pnpm --filter wireflip build
pnpm --filter website build
pnpm --filter browser-wireflip build
pnpm --filter browser-wireflip exec web-ext lint --source-dir dist/firefox
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH='/absolute/path/to/official/chrome' WIREFLIP_HEADLESS=1 \
  pnpm --filter browser-wireflip exec playwright test --workers=1
```

The Chromium run was official Chrome for Testing 156.0.8078.4 (Playwright build 1248), clean disposable profiles, desktop and 390×844. Firefox uses the existing test helper and a fresh app-data root:

```sh
TEST_FIREFOX_ROOT=$(mktemp -d /tmp/wireflip-firefox-test.XXXXXX)
mkdir "$TEST_FIREFOX_ROOT/AppData" "$TEST_FIREFOX_ROOT/LocalAppData"
export MOZ_APP_DATA="$TEST_FIREFOX_ROOT/AppData"
export MOZ_LOCAL_APP_DATA="$TEST_FIREFOX_ROOT/LocalAppData"
export FIREFOX_BINARY=/Applications/Firefox.app/Contents/MacOS/firefox
export GECKODRIVER=/absolute/path/to/official/geckodriver
python3 packages/browser-extension/tests/firefox/extension_test.py
python3 packages/browser-extension/tests/firefox/scenario_test.py
```

Local logs: `/tmp/wireflip-scenario-{unit,lint,full-chrome,e2e,website-qa,final-build}.log`. Chromium screenshots/downloads/results: the system temporary directory's `wireflip-scenario-evidence/`. Independent receiver/baseline screenshots: `/tmp/wireflip-handoff-*.png`, `/tmp/wireflip-baseline-*.png`. Firefox logs/screenshots/capabilities: local `artifacts/scenario-firefox-2026-11-15/` (uncommitted).

## Practical limits

This is one engineering handoff sample, not user-demand validation or a timed usability experiment. The populated-backup comparison observed 5 versus 7 logical actions through enable, but both needed two addresses. It does not establish a general click/time reduction. Default export deliberately omits arbitrary source content; missing content is an explicit fidelity gap. Public prose and newly authored synthetic defaults still need human review; arbitrary PII cannot be fully recognized automatically. V1 is loopback Fetch/XHR with JSON/plain text, not WS/SSE message replay, binary replay, sequence/probability faults, full HAR or Playwright export. Chrome/Firefox capabilities are not silently equated.
