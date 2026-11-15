# Local HTTP scenario handoff (v1)

This is local, reviewable engineering handoff. It is not a HAR recorder, production fault service, market-feed replay, matching-engine simulation or strategy-profit test. Request logs have no response body and are not exported as HAR.

## Alternatives considered

| Route | Idea / expected result | Advantages | Cost and suitable use | Recommendation |
| --- | --- | --- | --- | --- |
| A | Existing rule groups + manual instructions / full backup | No new format or UI | Receiver must inspect unrelated settings/IDs, avoid overwrite, rewrite scope and manually pause; good for one person's backup | 2/5 |
| B | Selected group → versioned, reviewable scenario → local bindings → paused new group | Reuses the engines, validator, quota and writer; receiver can inspect exactly what changes without replacing their workspace | Requires explicit replacement of arbitrary content and browser capability limits; best for a small HTTP reproduction handed to QA/developer/agent | **5/5 — implemented** |
| C | Playwright / HAR / agent export platform | Larger automation surface | HAR/body capture, browser semantics and executable-code conversion need separate design; delay until B proves useful | 1/5 now |

## Try the three synthetic scenarios

1. Build the candidate locally: `pnpm --filter browser-wireflip build`. Load `packages/browser-extension/dist/chrome` unpacked in an isolated Chrome-for-Testing profile, or install the local Firefox candidate in a disposable test profile. This feature is not published.
2. Run `pnpm --filter demo-server dev`; open `http://127.0.0.1:3000/scenarios/`. All data is labelled Sample data. Keep **explicit server fixtures** off for extension injection.
3. Open Wireflip Workspace → **Scenario packages** → **Import scenario** and select one of the three files in `examples/scenarios/`. Read its prerequisites, actions and browser requirements. Bind the local page origin and exact request URL(s) as listed in [the examples guide](../examples/scenarios/README.md). Do not use a production account or address.
4. **Preview local changes** shows newly generated rules and complete bound scope. **Save paused scenario** atomically adds a new group, with new IDs and a visible `rN → new ID` mapping. Existing settings/rules are retained. Duplicate imports get a numeric name suffix. If the workspace changed meanwhile, preview again.
5. While paused, verify the page still fetches normal data. **Enable selected scenario** explicitly starts saved rules across matching local tabs. Browser preparation is asynchronous: enabled is not proof of ready. Wait for the actual response/page state; requests before readiness may pass through.
6. Stale package: **Fetch data** returns actual HTTP 200 but an old synthetic timestamp. Failure package: **Probe HTTP** receives 503; **Probe network** rejects without an HTTP response. Slow package: **Probe slow** reaches the page's 400 ms abort deadline; this is client timeout, not a synthetic 503 or reasoned network failure.
7. **Stop scenario** pauses the group. Then **Recovery · fetch new data** must fetch a fresh, advancing timestamp/sequence. Confirm the previously affected endpoint also works normally. **Delete scenario and rules** removes only this group and its rules. Ordinary Workspace deletion of a scenario-marked group also deletes those rules, rather than resuming them as ungrouped rules.

Firefox accepts the delay subset. Synthetic status/offline semantics are rejected before import and enable: Firefox body replacement still contacts upstream and preserves upstream status, while network cancellation cannot reproduce Chrome's reason. The demo's explicitly labelled server-fixtures checkbox provides separate real 200-stale/503/delay references; it is never selected automatically and is not evidence of equivalent extension injection.

## Export and share

Choose a rule group in **Scenario packages → Export scenario → Prepare shared preview**. Original group/rule names, IDs, URLs (including userinfo/query), redirects, header names/values, mock bodies, SDK ownership, settings, migration backups and request history are not copied. Source free text is replaced by generic instructions. `rN` references are portable identifiers, not source IDs.

Write public purpose, prerequisites, steps and expected results. Arbitrary action content appears as an explicit required binding. Optionally author **new synthetic defaults** for body/headers; no original content is prefilled. Review the whole shared JSON and affirm the review switch before **Download scenario**. Filename is fixed, not derived from source text. Keep the downloaded file plus its public instructions together.

This is structural omission and explicit author review, not complete PII detection. Common credential patterns in authored defaults are rejected; arbitrary personal data in prose/body cannot be recognized completely. Never paste real credentials/PII into public instructions or synthetic defaults. Required original content that was omitted is a fidelity gap to fill deliberately, never silently stripped from a URL or replaced with a wider match.

## Format and invariants

`format: "wireflip-scenario"`, `version: 1` is independent of the storage schema and full backup format. Unknown fields/versions fail closed. Maximum file 128 KiB, 20 rules, 8 actions/rule, 120 bindings, 16 KiB/body, 100 groups and the workspace's existing rule quota. No JS evaluation or executable scripts. V1 limits rules to Fetch/XHR and JSON/plain text mock bodies; it does not mock document/script loads.

Bindings `{{bN}}` are typed: origin, exact URL, headers JSON, body or header-name JSON. Only exact canonical `http(s)` loopback origins (`localhost`, `127.0.0.1`, `[::1]`) and URLs are accepted. No wildcard, userinfo, fragments, unresolved placeholders or default addresses. Path/query matching is explicitly case-sensitive in the shared Chrome/Firefox/DNR matcher; existing rules retain their old case-insensitive default. Content-Type, Cache-Control and non-sensitive X- headers form the narrow header allowlist; navigation/connection/credential headers such as Location/Refresh/Host are rejected.

Import and delete go through the existing serialized background writer, with preview-state compare, current quota check, collision-checked UUIDs and rollback on application failure. Imported groups carry optional v1 source-reference metadata; no global storage version change. Re-editing an imported scenario still enforces its local scope and browser limits. Its rules cannot move out of the scenario group and escape a paused gate; delete/reimport to change that boundary. Existing whole-workspace backup retains its restore/merge purpose and is not a sharing format.

Out of scope: WebSocket/SSE messages, binary bodies, sequences/probability faults, full HAR, Playwright export, cloud/team/MCP services and production fault injection. Recovery depends on the upstream fixture being healthy and must be checked from a real response, not a rule-hit badge.

## Verification

See [scenario acceptance](scenario-acceptance.md) for this run's commands, actual browser results, independent handoff and remaining limits. Historical release results do not certify this candidate.
