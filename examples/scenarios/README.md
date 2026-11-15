# Three local HTTP handoff scenarios

These version-1 JSON packages contain synthetic sample data and typed binding
slots. They contain no saved workspace settings, SDK ownership, historical
requests or original URLs. They never execute scripts. Use a local unpacked
Wireflip build; this is an engineering handoff exercise, not evidence of actual
user demand or trading-system correctness.

1. Start the repository demo: `pnpm --dir packages/demo-server exec tsx src/index.ts`.
2. Open `http://127.0.0.1:3000/scenarios/` and leave **Use explicit local server
   fixtures** unchecked. With another `PORT`, use that port in every binding.
3. In Wireflip Workspace, import one scenario, read the purpose and requirements,
   fill the binding slots below and preview the exact resolved scope/actions.
4. Save as a paused new group. Probe once to confirm that importing has no effect.
   Explicitly enable the group, wait for preparation and probe the actual page.
5. Pause/stop before switching scenarios. Repeat the ordinary request and select
   **Recovery · fetch new data** to prove a fresh response. Delete the scenario and
   its rules when done; retain unrelated rules.

| File | b1 (page origin) | Other required URL bindings | Browser requirements |
| --- | --- | --- | --- |
| `stale-200.json` | `http://127.0.0.1:3000` | b2: `http://127.0.0.1:3000/scenario-api/data` | Chrome synthetic response; Firefox refuses equivalent mock |
| `http-and-network-failure.json` | same local origin | b2: `http://127.0.0.1:3000/scenario-api/http`; b5: `http://127.0.0.1:3000/scenario-api/network` | Chrome synthetic status and reasoned network failure; Firefox refuses |
| `slow-then-recover.json` | same local origin | b2: `http://127.0.0.1:3000/scenario-api/slow` | Chrome and Firefox delay subset |

The first two packages' b3/b4 defaults are explicitly synthetic JSON headers and
bodies. Do not replace them with real credentials or customer data. Binding is an
intentional local re-target, not a promise that an original endpoint's matching
semantics were preserved. Match URLs are exact (no wildcard), so no silent
query-stripping or scope broadening is needed.

Acceptance must inspect actual HTTP status/body and rendered page state:

- **Stale 200:** Fetch data reports `HTTP 200 · stale data`; HTTP succeeded but the
  timestamp is old. After stopping, Recovery reports new fresh data.
- **Failures:** Probe HTTP reports `HTTP 503`, while Probe network reports
  `Network failure · no HTTP response`. A fetch rejection must not be treated as
  an HTTP status or vice versa. Both become fresh HTTP 200 after stopping.
- **Slow / recovery:** Probe slow reports client timeout after its 400 ms deadline
  while the rule delays 1200 ms. Pausing restores a prompt HTTP 200; Recovery gets
  an advancing timestamp and sequence. A delay is not an offline response.

Firefox body replacement still reaches upstream and preserves upstream status;
these packages never silently turn a synthetic response into that weaker
behavior. The page's **explicit server fixtures** checkbox provides labeled
reference endpoints for stale 200, actual server 503 and 1200 ms slow response.
It changes the requested URLs, so it is not evidence that Firefox implements
Chrome-only scenario capabilities. The normal network endpoint remains HTTP 200
unless an equivalent supported rule changes it.

All packages include detailed prerequisites, steps, expected results and cleanup.
No WebSocket/SSE messages, sequence/probability engine, binary response, HAR,
Playwright export or trading account is included. See
[the demo fixture guide](../../packages/demo-server/README.md#local-scenario-handoff-lab).
