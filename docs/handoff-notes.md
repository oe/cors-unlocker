# Independent engineering handoff — 2026-11-15

A separate receiver agent performed this check using only
`examples/scenarios/README.md`, `docs/scenarios.md`, the scenario file and the
built extension UI. It did not inspect the core scenario implementation, UI
source or acceptance tests. This is an engineering transfer check, not user
research or proof of product demand. The receiver also authored the separate
demo fixture and therefore knew its endpoint semantics; it was independent of
the scenario import/export implementation, not a completely unfamiliar user.

## Environment and exact path

- Disposable, initially empty Chromium profile; official Chrome for Testing
  156.0.8078.4 (Playwright browser build 1248); repository Playwright dependency; headless with the actual unpacked
  `packages/browser-extension/dist/chrome` extension loaded.
- Browser plugin absent. No extension runtime APIs, storage writes, network
  stubs, or direct scenario functions were used for the receiver UI acceptance.
- Actual demo: `http://127.0.0.1:31871/scenarios/`; explicit server fixtures off.
- File: `examples/scenarios/slow-then-recover.json`.
- b1: `http://127.0.0.1:31871`; b2:
  `http://127.0.0.1:31871/scenario-api/slow`.

Observed steps:

1. Open Workspace, then **Scenario packages**. The default Import scenario tab
   exposed **Scenario JSON file**.
2. Select the slow package. Read its prerequisites, requirements (`delay`), steps
   and expected results. Fill the two labeled binding fields from the guide.
3. Fetch the ordinary **Probe slow** baseline: actual `HTTP 200 · fresh data`.
4. Select **Preview local changes**. The preview showed one new rule, exact
   local origin/URL, GET, Fetch/XHR, case-sensitive scope and 1200 ms delay.
5. Select **Save paused scenario**. UI displayed a new `r1 → UUID` mapping and
   **Group paused**. **Probe slow** still returned actual fresh HTTP 200.
6. Select **Enable selected scenario**. The UI explicitly warned that browser
   preparation is asynchronous and actual response verification is required.
   **Probe slow** then produced `Client timeout · aborted after 400 ms`.
7. Select **Stop scenario**, wait for **Group paused**, and repeat **Probe slow**:
   fresh HTTP 200. **Recovery · fetch new data** then reported
   `HTTP 200 · recovered with new data`, with an advancing synthetic timestamp.
8. Select **Delete scenario and rules** and accept the native confirmation
   `Delete this group and all its rules?`. After closing the panel, Workspace
   showed zero rules, matching the initial clean profile.

No page errors were recorded. The flow did not ask the receiver to edit raw
rule JSON, infer status from a match counter, or silently select server fallback.
The first automated delete click was cancelled by Playwright's default dialog
handling; accepting the visible native confirmation completed deletion. This
was a harness behavior, not a product failure.

## Handoff friction and comparison

The receiver supplied exactly **two configuration strings** (origin and exact
URL), chose one package, reviewed the generated rule, saved paused, and explicitly
enabled it. `bN` plus a type is generic; the endpoint meaning of b1/b2 comes from
the package prerequisites and README. This was sufficient for the one-rule
sample but a richer binding label would help larger scenarios.

### Actual populated full-backup baseline

A second check used separate disposable sender and receiver profiles with the
same actual extension build. The sender prepared one paused slow rule at
`http://127.0.0.1:31871/scenario-api/slow`, then used **Data → Export** to download
the full backup. The receiver's application was deliberately on
`http://localhost:31871/scenarios/`, requiring a different page origin and exact
URL. The source remained paused for safety.

Observed receiver path:

1. **Data → Import**: select the populated backup. Preview showed **1 added,
   0 replaced, 0 removed, 1 group, 1 paused**. Default merge mode visibly warned
   that matching IDs are overwritten and current settings retained.
2. **Apply import → Rules → Edit Scenario r1**. The rule still contained the
   sender's `127.0.0.1` scope. It did not affect the receiver's localhost page.
3. Manually edit **Page origins** to `http://localhost:31871` and **Request URL
   pattern** to `http://localhost:31871/scenario-api/slow`, then **Save rule**.
4. Confirm **Probe slow** still gives fresh HTTP 200 while the group is paused.
   Turn on the existing group switch. The actual page then reports client
   timeout after 400 ms.
5. Turn the group switch off. The same endpoint returns fresh HTTP 200;
   **Recovery · fetch new data** obtains a newer timestamp. Export receiver state
   through Data for inspection, then close and remove both disposable profiles.

The downloaded source backup contained the full state keys `migration`,
`profiles`, `rules`, `schemaVersion` and `settings`. After receiver retargeting,
rule/group IDs were unchanged, scope had changed to localhost, and the group
was paused. Both exported states retained case-sensitive matching. The full
backup had the group name and r1 provenance marker, but no purpose,
prerequisites, reproduction steps or expected-results text. Those meanings had
to travel in separate manual instructions. It did not lose the delay behavior
in this successful run; it preserved workspace-oriented data and original
scope that the receiver had to examine and change.

| Observed receiver workflow | Configuration strings entered | Non-field logical UI actions through enable (excluding probes/cleanup) |
| --- | --- | --- |
| Scenario package | 2: origin + exact request URL | 5: Scenario packages, select file, Preview, Save paused, Enable selected scenario |
| Populated full backup + manual guide | 2: edit Page origins + Request URL pattern | 7: Data, select file, Apply import, Rules, Edit rule, Save rule, enable group switch |

File selection is counted as one logical UI action in both paths, not as a
claim about every operating-system chooser click. This is a single one-rule
engineering comparison, not a timed usability study. In this sample B avoided
two navigation/editor actions, **did not reduce typed configuration fields**,
and carried the reproduction instructions in the package. A full backup can
also be transferred successfully when the sender pauses it and the receiver
follows a complete guide; it does not itself guarantee a paused append or new
IDs. This check intentionally did not import an enabled source backup.

The observed package benefit is deliberate required rebinding before an atomic
paused append, separate browser requirements, public instructions, and fresh
IDs without an unrelated workspace payload. Default scenario export
intentionally loses original names, addresses, headers and arbitrary bodies and
requires explicit synthetic replacement; this fidelity gap is visible and
cannot be counted as automatic lossless replay.

### UI finding from the baseline

The imported scenario's ordinary rule editor displayed generic guidance:
**Use * as a wildcard. Matching is case-insensitive**, and its page-origin help
also invited `*`. That contradicted the scenario's exact local/case-sensitive
policy, even though actual exported receiver state retained case-sensitive
matching and exact local scope. The finding was reported promptly. The main
implementer rebuilt the conditional scenario guidance. The receiver visually
reviewed the final `scenario-editor-exact-scope.png` screenshot: Page origins
now says loopback origins only with no wildcards, and Request URL pattern now
says exact and case-sensitive with no wildcards. The visible paused-group state
and exact local addresses agree with that policy. This resolves the observed
copy finding; the old screenshot remains before-fix evidence. This final check
is screenshot review, not a fresh repetition of the entire baseline flow.

## Evidence and limits

Screenshots (local, outside source control):

- `/tmp/wireflip-handoff-preview.png`
- `/tmp/wireflip-handoff-enabled.png`
- `/tmp/wireflip-handoff-timeout.png`
- `/tmp/wireflip-handoff-recovery.png`
- `/tmp/wireflip-handoff-deleted.png`
- `/tmp/wireflip-handoff-backup-preview.png` (initial empty preview only)
- `/tmp/wireflip-baseline-populated-import.png`
- `/tmp/wireflip-baseline-retarget.png` (finding: obsolete generic helper copy)
- `/tmp/wireflip-baseline-timeout.png`
- `/tmp/wireflip-baseline-recovery.png`
- `/var/folders/rx/1w3qsrz50f5136hpv0mffclw0000gn/T/wireflip-scenario-evidence/scenario-editor-exact-scope.png` (final helper-copy fix, visually reviewed)
- `/tmp/wireflip-populated-slow-backup.json` and
  `/tmp/wireflip-populated-receiver-after.json` (synthetic downloaded data only)

This independent check covered the supplied delay package in Chrome. It did not
independently cover Firefox, all three packages, every locale, or preservation
of unrelated rules in a populated receiver profile. It now includes a populated
full-backup transfer between separate sender/receiver profiles; the scenario
receiver check still consumes the supplied hand-authored package. The broader
export-to-second-profile acceptance belongs to the main suite and must not be
attributed to this check.


## Local fixture cleanup

The receiver's own demo process on port 31871 was stopped after the final
review. Restart this exact local fixture when needed:

```sh
PORT=31871 pnpm --dir packages/demo-server exec tsx src/index.ts
# Then open http://127.0.0.1:31871/scenarios/
```

No unrelated server, user browser profile or production process was stopped.
