# Demo Server

A demonstration server for testing CORS functionality with the Wireflip extension.

## Overview

This server provides various endpoints to test different CORS scenarios including:

- Simple CORS requests
- Preflight requests
- Requests with credentials
- Custom headers testing
- Different HTTP methods
- Error scenarios

## Quick Start

```bash
# Install dependencies
pnpm install

# Start development server
pnpm dev
```

The server will start on `http://localhost:3000` by default.

## Testing Domains

You can test cross-origin requests using these local domains:

- `http://abc.localhost:3000` - Primary test domain
- `http://api.localhost:3000` - API simulation domain
- `http://app.localhost:3000` - Application domain

All domains point to the same server but allow testing cross-origin scenarios.

## Available Endpoints

### Basic Endpoints

- `GET /` - Server information and available endpoints
- `GET /health` - Health check endpoint
- `GET /time` - Current server time

### CORS Testing Endpoints

- `GET /api/users` - Simple GET request
- `POST /api/users` - POST request with JSON body
- `PUT /api/users/:id` - PUT request with parameters
- `DELETE /api/users/:id` - DELETE request
- `OPTIONS /api/*` - Preflight request handler

### Authentication Testing

- `GET /api/protected` - Requires authentication headers
- `POST /api/login` - Login simulation
- `GET /api/profile` - Profile data with credentials

### Custom Headers Testing

- `GET /api/custom-headers` - Responds with custom headers
- `POST /api/custom-headers` - Accepts custom headers
- `GET /api/headers-echo` - Echoes received headers

### Error Scenarios

- `GET /api/error/:code` - Returns specific HTTP error codes
- `GET /api/timeout` - Simulates timeout (5s delay)
- `GET /api/large` - Returns large response (for testing)

## Usage Examples

### Testing with Wireflip

1. Open `http://abc.localhost:3000` in your browser
2. Try making requests to `http://api.localhost:3000/api/users`
3. Enable Wireflip for the domain
4. Test various scenarios with/without credentials

### Using curl

```bash
# Simple request
curl http://localhost:3000/api/users

# With custom headers
curl -H "X-Custom-Token: test123" http://localhost:3000/api/custom-headers

# POST with JSON
curl -X POST -H "Content-Type: application/json" \
  -d '{"name":"John","email":"john@example.com"}' \
  http://localhost:3000/api/users
```

## Development

The server is built with:

- **Hono** - Fast web framework
- **TypeScript** - Type safety
- **tsx** - TypeScript execution with hot reload

Server configuration can be modified in `src/config.ts`.

## Local scenario handoff lab

Run from the repository root:

```sh
pnpm --dir packages/demo-server exec tsx src/index.ts
# Optional separate test port:
PORT=31871 pnpm --dir packages/demo-server exec tsx src/index.ts
```

Open **http://127.0.0.1:3000/scenarios/** (or the chosen port). These new
routes require a loopback socket and a `localhost`, `127.0.0.1` or `[::1]` Host;
remote callers and non-loopback Host values are rejected. The legacy CORS demo
routes retain their existing behavior. No accounts, real market data, credentials
or trading systems are involved. This is a synthetic HTTP UI, not an exchange,
WebSocket replay or strategy-profitability test.

Prerequisites: an unpacked local Wireflip build, the demo server, no competing
rules for these endpoints, and an imported scenario bound to the exact page
origin and request URLs. Keep **Use explicit local server fixtures** unchecked
for extension acceptance. Verify the browser has finished preparing matching
rules before probing; the page reports a result only after the real fetch.

| Probe | Normal exact endpoint | Fault to apply | Expected actual page result |
| --- | --- | --- | --- |
| Fetch data | `/scenario-api/data` | HTTP 200 JSON body with `sampleData: true`, `updatedAt: 946684800000`, `symbol: "DEMO-USD"`, `price: 42.25` | `HTTP 200 · stale data` |
| Probe HTTP | `/scenario-api/http` | Synthetic HTTP 503 response | `HTTP 503` (fetch resolves; it is not a network failure) |
| Probe network | `/scenario-api/network` | Supported network-failure action | `Network failure · no HTTP response` (fetch rejects) |
| Probe slow | `/scenario-api/slow` | Delay of at least 1000 ms | `Client timeout · aborted after 400 ms` |
| Recovery | `/scenario-api/data` | Stop/pause the entire scenario and wait for execution to stop | `HTTP 200 · recovered with new data`, advancing `updatedAt` and `sequence` |

All four normal endpoints return fresh HTTP 200 with a monotonic timestamp and
incrementing sequence. The timestamp is considered stale after 30 seconds.
The page intentionally uses `credentials: 'omit'`, `cache: 'no-store'`, a 400 ms
client deadline and text-only rendering. A delay action means a slow response;
it does not mean HTTP 503 or a reasoned offline failure. A rule's match counter
is not acceptance evidence: inspect the actual status/body and the page state.

Firefox cannot synthesize status/offline responses equivalent to Chrome's
mock. Its body replacement still accesses upstream and preserves upstream
status. Do not import or enable a scenario that requires equivalent synthetic
status/offline behavior there. For an explicitly labeled server-side reference,
check **Use explicit local server fixtures**: Fetch data then calls
`/scenario-api/stale` (200 with old timestamp), Probe HTTP calls
`/scenario-api/unavailable` (actual 503), and Probe slow calls
`/scenario-api/slow-fixture` (1200 ms). This checkbox changes the requested
endpoint and is a fixture comparison, not proof that Firefox supports an
unsupported mock. Probe network remains normal, because a server-generated
HTTP response cannot faithfully stand in for a browser network failure.

Cleanup: pause or delete the imported group and its rules, uncheck the explicit
server fixtures option, select **Recovery · fetch new data**, and verify a fresh
response. Also verify another tab at the same origin and navigate away/back;
enabled rules may affect any matching page, while unrelated origins should not
be affected. Stop the server process after testing. Scenario routes never echo
incoming query strings or headers; their request logs use a constant label so a
synthetic secret canary in a test URL does not enter this fixture's server log.
Do not use the old `/api/headers-echo` route for secret-canary acceptance.
