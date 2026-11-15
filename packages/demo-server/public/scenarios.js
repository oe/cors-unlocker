// This page only handles synthetic local data and never reads credential headers.
const result = document.querySelector('#result');
const semantics = document.querySelector('#semantics');
const payload = document.querySelector('#payload');
const origin = document.querySelector('#origin');
const url = document.querySelector('#url');
const fixtures = document.querySelector('#server-fixtures');
const buttons = [...document.querySelectorAll('button')];
origin.textContent = location.origin;
let previousTimestamp = null;
let running = false;
function show(kind, title, detail, value) {
  result.dataset.kind = kind;
  result.textContent = title;
  semantics.textContent = detail;
  payload.textContent = value;
}
async function probe(route, recovery = false) {
  if (running) return;
  running = true;
  buttons.forEach(button => { button.disabled = true; });
  const fallback = { data: 'stale', http: 'unavailable', slow: 'slow-fixture' };
  const target = '/scenario-api/' + (!recovery && fixtures.checked ? (fallback[route] || route) : route);
  url.textContent = location.origin + target;
  const controller = new AbortController();
  const start = performance.now();
  const deadline = setTimeout(() => controller.abort(), 400);
  show('pending', 'Waiting for an actual response', 'No readiness or success is assumed before fetch completes', 'Request in progress');
  try {
    const response = await fetch(target, { cache: 'no-store', signal: controller.signal, credentials: 'omit' });
    const text = await response.text();
    if (!response.ok) {
      show('http-error', 'HTTP ' + response.status, 'Fetch resolved with an HTTP response. This is not a network failure', text);
      return;
    }
    let data;
    try { data = JSON.parse(text); } catch {
      show('invalid', 'HTTP ' + response.status + ' · invalid sample JSON', 'The response body was received but is not usable synthetic data', text);
      return;
    }
    if (data.sampleData !== true || !Number.isFinite(data.updatedAt)) {
      show('invalid', 'HTTP ' + response.status + ' · sample contract missing', 'Expected sampleData: true and a numeric updatedAt', text);
      return;
    }
    const stale = Date.now() - data.updatedAt > 30_000;
    if (stale) {
      show('stale', 'HTTP ' + response.status + ' · stale data', 'The request succeeded, but its timestamp is more than 30 seconds old', text);
    } else if (recovery && previousTimestamp !== null && data.updatedAt <= previousTimestamp) {
      show('unchanged', 'HTTP ' + response.status + ' · unchanged data', 'Recovery is not proven: the timestamp did not advance', text);
    } else {
      const recovered = recovery && previousTimestamp !== null;
      show('fresh', 'HTTP ' + response.status + (recovered ? ' · recovered with new data' : ' · fresh data'), (recovery && !recovered ? 'First fresh baseline; repeat after a fault to prove recovery. ' : '') + 'Actual response received in ' + Math.round(performance.now() - start) + ' ms; timestamp ' + data.updatedAt, text);
    }
    previousTimestamp = data.updatedAt;
  } catch (error) {
    if (controller.signal.aborted) {
      show('timeout', 'Client timeout · aborted after 400 ms', 'No completed HTTP response reached this page before its deadline. Delay is not an HTTP error status', 'No completed response body');
    } else {
      show('network-error', 'Network failure · no HTTP response', 'Fetch rejected before an HTTP response was available. The browser does not expose the specific network failure reason', 'No HTTP status or response body');
    }
  } finally {
    clearTimeout(deadline);
    running = false;
    buttons.forEach(button => { button.disabled = false; });
  }
}
buttons.forEach(button => {
  button.addEventListener('click', () => probe(button.dataset.route || 'data', button.id === 'recover'));
});
