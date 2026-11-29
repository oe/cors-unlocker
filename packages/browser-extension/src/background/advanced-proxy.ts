import { ensureSavedRuleRuntime, scheduleSavedRuleRuntime, pauseSavedRuleRuntime, resumeSavedRuleRuntime, pausedRuleOrigin } from './rule-runtime-bridge';
import { batchTabNotifications, waitForDelay } from './session-work';
import { refreshToolbarTab } from './toolbar-status';
import browser from 'webextension-polyfill';
import { logger } from '@/common/logger';
import { mergeHeaders } from '@/common/rules';
import { mergeHeaderMaps } from '@/common/validation';
import {
  APP_STATE_KEY,
  ensureProxyAppState,
  effectiveRules,
  isProxyAppState,
  type IProxyAction,
  type IProxyRule,
  type ProxyHeaderMap,
} from '@/common/proxy-state';
import { globMatches, normalizeResourceType } from '@/common/request-match';
import { EMPTY_QUICK_CONTROLS, hasRuntimeRules, hasActiveQuickControls, hasRedirectHeaders, parseQuickControls, quickControlRules, type QuickControls } from '@/common/quick-controls';

const PROTOCOL_VERSION = '1.3';

export type AdvancedProxyPhase = 'disabled' | 'connecting' | 'connected' | 'error';

export interface IAdvancedProxyStatus {
  tabId: number;
  phase: AdvancedProxyPhase;
  recording?: boolean;
  origin?: string;
  error?: string;
  quickControls?: QuickControls;
  captureEnabled?: boolean;
}

export interface IRequestLogEntry {
  id: string;
  tabId: number;
  url: string;
  method: string;
  resourceType: string;
  status?: number;
  startedAt: number;
  duration?: number;
  requestHeaders: ProxyHeaderMap;
  responseHeaders?: ProxyHeaderMap;
  matchedRuleIds: string[];
  matchedRules?: Array<{ id: string; name: string }>;
  changes?: Array<{ label: string; before?: string; after: string }>;
  diagnostics: string[];
  outcome: 'pending' | 'continued' | 'mocked' | 'blocked' | 'failed';
}

interface IAdvancedProxySession {
  recording: boolean;
  abort: AbortController;
  origin: string;
  startedByQuickControls: boolean;
  captureEnabled: boolean;
  captureQueue?: Promise<void>;
  intercepting: boolean;
  observing: boolean;
  networkEnabled: boolean;
  bypassingCache: boolean;
  networkRequests: Map<string, IRequestLogEntry>;
  quickControls: QuickControls;
}

interface IHeaderEntry {
  name: string;
  value: string;
}

interface IRequestPausedParams {
  requestId: string;
  networkId?: string;
  request: {
    url: string;
    method: string;
    headers: Record<string, string>;
    postData?: string;
  };
  resourceType?: string;
  responseStatusCode?: number;
  responseStatusText?: string;
  responseHeaders?: IHeaderEntry[];
  responseErrorReason?: string;
}

const sessions = new Map<number, IAdvancedProxySession>();
interface PendingConnection {
  abort: AbortController;
  origin?: string;
  attached: boolean;
  closed: boolean;
  cleaningUp: boolean;
  promise: Promise<IAdvancedProxyStatus>;
}
const pendingConnections = new Map<number, PendingConnection>();
const statuses = new Map<number, IAdvancedProxyStatus>();
const requestLogs = new Map<number, IRequestLogEntry[]>();
const requestIndexes = new Map<string, IRequestLogEntry>();
const redirectedRequests = new Map<string, { session: IAdvancedProxySession; url: string; method: string; resourceType?: string }>();
const networkLinks = new WeakMap<IRequestLogEntry, { id: string; fetchKey?: string }>();
let nextNetworkEntry = 0;
let cachedRules: IProxyRule[] = [];
let requestLogLimit = 500;

const SENSITIVE_HEADERS = new Set(['authorization', 'cookie', 'proxy-authorization', 'set-cookie']);

function headersToMap(headers: IHeaderEntry[]): ProxyHeaderMap {
  return Object.fromEntries(headers.map((header) => [header.name, header.value]));
}

function redactHeaders(headers: ProxyHeaderMap): ProxyHeaderMap {
  const redacted = { ...headers };
  for (const name of Object.keys(redacted)) {
    if (SENSITIVE_HEADERS.has(name.toLowerCase())) redacted[name] = '••••••••';
  }
  return redacted;
}


function matchingRules(session: IAdvancedProxySession, params: IRequestPausedParams): IProxyRule[] {
  if (!cachedRules.length && !session.quickControls.cors && !session.quickControls.delayMs && !session.quickControls.failure) return [];
  const method = params.request.method.toUpperCase();
  const resourceType = normalizeResourceType(params.resourceType);
  return [...quickControlRules(session.origin, session.quickControls), ...cachedRules].filter((rule) => rule.enabled
    && rule.match.initiatorOrigins.some((origin) => origin === '*' || origin === session.origin)
    && globMatches(rule.match.urlPattern, params.request.url, rule.match.caseSensitive)
    && (!rule.match.methods?.length || rule.match.methods.includes(method))
    && (!rule.match.resourceTypes?.length || rule.match.resourceTypes.some(
      (expected) => normalizeResourceType(expected) === resourceType,
    )));
}

function recordRequest(tabId: number, params: IRequestPausedParams, rules: IProxyRule[], networkId?: string): IRequestLogEntry {
  const entry: IRequestLogEntry = {
    id: params.requestId,
    tabId,
    url: params.request.url,
    method: params.request.method,
    resourceType: normalizeResourceType(params.resourceType),
    startedAt: Date.now(),
    requestHeaders: redactHeaders(params.request.headers),
    matchedRuleIds: rules.map((rule) => rule.id),
    matchedRules: rules.map(({ id, name }) => ({ id, name })),
    changes: [],
    diagnostics: [],
    outcome: 'pending',
  };
  const entries = requestLogs.get(tabId) || [];
  entries.push(entry);
  if (entries.length > requestLogLimit) {
    for (const evicted of entries.splice(0, entries.length - requestLogLimit)) {
      const link = networkLinks.get(evicted);
      const session = sessions.get(tabId);
      if (link && session?.networkRequests.get(link.id) === evicted) {
        session.networkRequests.delete(link.id);
        finishNetworkCapture(tabId, session);
      }
      const key = link?.fetchKey ?? `${tabId}:${evicted.id}`;
      if (requestIndexes.get(key) === evicted) requestIndexes.delete(key);
    }
  }
  requestLogs.set(tabId, entries);
  if (networkId) {
    networkLinks.set(entry, { id: networkId });
    sessions.get(tabId)?.networkRequests.set(networkId, entry);
  } else requestIndexes.set(`${tabId}:${params.requestId}`, entry);
  return entry;
}

function updateRequestLog(tabId: number, params: IRequestPausedParams, outcome?: IRequestLogEntry['outcome'],
  entry = requestIndexes.get(`${tabId}:${params.requestId}`)) {
  if (!entry) return;
  if (typeof params.responseStatusCode === 'number') entry.status = params.responseStatusCode;
  if (params.responseHeaders) entry.responseHeaders = redactHeaders(headersToMap(params.responseHeaders));
  if (outcome) entry.outcome = outcome;
  entry.duration = Date.now() - entry.startedAt;
}

function allActions(rules: IProxyRule[]): IProxyAction[] {
  return rules.flatMap((rule) => rule.actions);
}

function actionOfType<T extends IProxyAction['type']>(
  actions: IProxyAction[],
  type: T,
): Extract<IProxyAction, { type: T }> | undefined {
  return actions.find((action): action is Extract<IProxyAction, { type: T }> => action.type === type);
}

function toHeaderEntries(headers: ProxyHeaderMap): IHeaderEntry[] {
  return Object.entries(headers).map(([name, value]) => ({ name, value }));
}

function getHeader(headers: Record<string, string>, name: string): string | undefined {
  const target = name.toLowerCase();
  return Object.entries(headers).find(([header]) => header.toLowerCase() === target)?.[1];
}

function upsertHeader(
  headers: IHeaderEntry[],
  name: string,
  value: string,
): IHeaderEntry[] {
  return [
    ...headers.filter((header) => header.name.toLowerCase() !== name.toLowerCase()),
    { name, value },
  ];
}

function createCorsHeaders(
  session: IAdvancedProxySession,
  requestHeaders: Record<string, string>,
  cors: Extract<IProxyAction, { type: 'cors' }>,
): IHeaderEntry[] {
  const requestOrigin = getHeader(requestHeaders, 'origin') || session.origin;
  const requestedMethod = getHeader(requestHeaders, 'access-control-request-method');
  const requestedHeaders = getHeader(requestHeaders, 'access-control-request-headers');
  const headers: IHeaderEntry[] = [
    { name: 'Access-Control-Allow-Origin', value: (cors.allowCredentials || cors.allowOrigin === 'initiator') ? requestOrigin : '*' },
    { name: 'Access-Control-Allow-Methods', value: requestedMethod || cors.allowMethods.join(', ') },
    { name: 'Access-Control-Allow-Headers', value: requestedHeaders || mergeHeaders(cors.allowHeaders.join(',')).join(', ') },
    { name: 'Access-Control-Max-Age', value: '600' },
  ];
  if (cors.allowCredentials) {
    headers.push({ name: 'Access-Control-Allow-Credentials', value: 'true' });
  }
  return headers;
}

async function notifyStatus(status: IAdvancedProxyStatus) {
  if (status.phase === 'connected') status.recording = sessions.get(status.tabId)?.recording === true;
  statuses.set(status.tabId, status);
  void refreshToolbarTab(status.tabId);
  await browser.runtime.sendMessage({
    type: 'advancedProxyStatusChange',
    payload: status,
  }).catch(() => undefined);
  scheduleSavedRuleRuntime(status.tabId);
}

async function continueUnchanged(tabId: number, requestId: string) {
  await chrome.debugger.sendCommand({ tabId }, 'Fetch.continueRequest', { requestId });
}

function encodeBody(body: string): string {
  const bytes = new TextEncoder().encode(body);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

const logNotifications = batchTabNotifications((tabId) => {
  void browser.runtime.sendMessage({ type: 'advancedProxyLogChange', payload: { tabId } }).catch(() => undefined);
});
const notifyLogChanged = (tabId: number) => logNotifications.notify(tabId);

async function handleRequestPaused(tabId: number, params: IRequestPausedParams) {
  const session = sessions.get(tabId);
  if (!session) {
    await continueUnchanged(tabId, params.requestId);
    return;
  }

  const key = `${tabId}:${params.requestId}`;
  const observed = params.networkId ? session.networkRequests.get(params.networkId) : undefined;
  if (params.responseErrorReason) {
    redirectedRequests.delete(key);
    const failed = requestIndexes.get(key) ?? observed;
    if (failed) { failed.outcome = 'failed'; failed.duration = Date.now() - failed.startedAt; failed.diagnostics.push(params.responseErrorReason); }
    await continueUnchanged(tabId, params.requestId);
    notifyLogChanged(tabId);
    return;
  }
  const isResponseStage = typeof params.responseStatusCode === 'number';
  const redirected = isResponseStage ? redirectedRequests.get(key) : undefined;
  const original = redirected?.session === session ? redirected : undefined;
  if (isResponseStage) redirectedRequests.delete(key);
  const rules = matchingRules(session, original ? {
    ...params,
    request: { ...params.request, url: original.url, method: original.method },
    resourceType: original.resourceType,
  } : params);
  // A request can straddle Network observation and Fetch interception.
  // Keep its original row and selection when Fetch takes ownership.
  if (observed && !isResponseStage) {
    session.networkRequests.delete(params.networkId!);
    networkLinks.get(observed)!.fetchKey = key;
    requestIndexes.set(key, observed);
    finishNetworkCapture(tabId, session);
  }
  if (observed && rules.length) {
    observed.matchedRuleIds = rules.map(rule => rule.id);
    observed.matchedRules = rules.map(({id, name}) => ({id, name}));
  }
  if (rules.length === 0) {
    // Release the browser before copying headers or building log entries.
    const resumed = continueUnchanged(tabId, params.requestId);
    if (isResponseStage && (observed || requestIndexes.has(key))) {
      updateRequestLog(tabId, params, 'continued', observed ?? requestIndexes.get(key));
      notifyLogChanged(tabId);
    } else if (!isResponseStage && session.recording) {
      const entry = observed ?? recordRequest(tabId, params, rules);
      await resumed;
      if (entry.outcome === 'pending') entry.outcome = 'continued';
      notifyLogChanged(tabId);
      return;
    }
    await resumed;
    return;
  }
  const actions = allActions(rules);
  const cors = actionOfType(actions, 'cors');
  const entry = observed ?? (isResponseStage ? requestIndexes.get(key) : recordRequest(tabId, params, rules));
  const isCorsPreflight = !isResponseStage
    && params.request.method.toUpperCase() === 'OPTIONS'
    && !!getHeader(params.request.headers, 'access-control-request-method');

  if (!isResponseStage) {
    const delayAction = actionOfType(actions, 'delay');
    if (delayAction) {
      if (!await waitForDelay(delayAction.milliseconds, session.abort.signal)) return;
      entry?.changes?.push({ label: 'Delay', after: `${Math.min(Math.max(delayAction.milliseconds, 0), 30_000)} ms` });
    }

    if (sessions.get(tabId) !== session) return;

    if (actionOfType(actions, 'block')) {
      await chrome.debugger.sendCommand({ tabId }, 'Fetch.failRequest', {
        requestId: params.requestId,
        errorReason: 'BlockedByClient',
      });
      if (entry) {
        entry.outcome = 'blocked';
        entry.duration = Date.now() - entry.startedAt;
        entry.changes?.push({ label: 'Request blocked', after: 'BlockedByClient' });
      }
      notifyLogChanged(tabId);
      return;
    }

    const failureAction = actionOfType(actions, 'networkFailure');
    if (failureAction) {
      await chrome.debugger.sendCommand({ tabId }, 'Fetch.failRequest', {
        requestId: params.requestId,
        errorReason: failureAction.reason || 'Failed',
      });
      if (entry) entry.outcome = 'failed';
      entry?.changes?.push({ label: 'Simulated failure', after: failureAction.reason || 'Failed' });
      notifyLogChanged(tabId);
      return;
    }

    const mockAction = actionOfType(actions, 'mockResponse');
    if (mockAction) {
      const mockHeaders = mergeHeaderMaps(
        { 'Content-Type': 'application/json; charset=utf-8' },
        cors ? headersToMap(createCorsHeaders(session, params.request.headers, cors)) : {},
        mockAction.headers,
      );
      await chrome.debugger.sendCommand({ tabId }, 'Fetch.fulfillRequest', {
        requestId: params.requestId,
        responseCode: Math.min(Math.max(mockAction.status, 100), 599),
        responseHeaders: toHeaderEntries(mockHeaders),
        body: encodeBody(mockAction.body),
      });
      if (entry) {
        entry.status = mockAction.status;
        entry.responseHeaders = redactHeaders(mockHeaders);
        entry.changes?.push({ label: 'Local mock', after: `HTTP ${mockAction.status}; ${new TextEncoder().encode(mockAction.body).length} bytes; server not contacted` });
        entry.outcome = 'mocked';
        entry.duration = Date.now() - entry.startedAt;
      }
      notifyLogChanged(tabId);
      return;
    }
  }

  if (isCorsPreflight && cors) {
    await chrome.debugger.sendCommand({ tabId }, 'Fetch.fulfillRequest', {
      requestId: params.requestId,
      responseCode: 204,
      responsePhrase: 'No Content',
      responseHeaders: createCorsHeaders(session, params.request.headers, cors),
    });
    if (entry) {
      entry.status = 204;
      entry.outcome = 'mocked';
      entry.duration = Date.now() - entry.startedAt;
      entry.diagnostics.push('CORS preflight was synthesized locally with status 204.');
    }
    notifyLogChanged(tabId);
    return;
  }

  if (!isResponseStage) {
    const redirectAction = actionOfType(actions, 'redirect');
    const requestHeaderActions = actions.filter(
      (action): action is Extract<IProxyAction, { type: 'setRequestHeaders' }> => action.type === 'setRequestHeaders',
    );
    const mergedRequestHeaders = requestHeaderActions.reduce(
      (headers, action) => mergeHeaderMaps(headers, action.headers),
      { ...params.request.headers },
    );
    if (redirectAction && rules.some(hasRedirectHeaders)) redirectedRequests.set(key, {
      session, url: params.request.url, method: params.request.method, resourceType: params.resourceType,
    });
    await chrome.debugger.sendCommand({ tabId }, 'Fetch.continueRequest', {
      requestId: params.requestId,
      ...(redirectAction ? { url: redirectAction.url } : {}),
      ...(requestHeaderActions.length > 0 ? { headers: toHeaderEntries(mergedRequestHeaders) } : {}),
    });
    if (entry) entry.outcome = 'continued';
    if (redirectAction) entry?.changes?.push({ label: 'Redirect', before: params.request.url, after: redirectAction.url });
    for (const action of requestHeaderActions) {
      for (const [name, value] of Object.entries(action.headers)) {
        entry?.changes?.push({ label: `Request header: ${name}`, before: redactHeaders({ [name]: getHeader(params.request.headers, name) || '(absent)' })[name], after: redactHeaders({ [name]: value })[name] });
      }
    }
    notifyLogChanged(tabId);
    return;
  }

  const shouldPatchResponse = isResponseStage
    && (!!cors || actions.some((action) => action.type === 'setResponseHeaders'));
  if (!shouldPatchResponse) {
    updateRequestLog(tabId, params, 'continued', entry);
    await continueUnchanged(tabId, params.requestId);
    notifyLogChanged(tabId);
    return;
  }

  let headers = params.responseHeaders || [];
  for (const header of cors ? createCorsHeaders(session, params.request.headers, cors) : []) {
    headers = upsertHeader(headers, header.name, header.value);
  }
  const responseHeaderActions = actions.filter(
    (action): action is Extract<IProxyAction, { type: 'setResponseHeaders' }> => action.type === 'setResponseHeaders',
  );
  for (const action of responseHeaderActions) {
    for (const [name, value] of Object.entries(action.headers)) {
      headers = upsertHeader(headers, name, value);
    }
  }

  try {
    await chrome.debugger.sendCommand({ tabId }, 'Fetch.continueResponse', {
      requestId: params.requestId,
      responseCode: params.responseStatusCode,
      responsePhrase: params.responseStatusText,
      responseHeaders: headers,
    });
    updateRequestLog(tabId, { ...params, responseHeaders: headers }, 'continued', entry);
    const original = headersToMap(params.responseHeaders || []);
    for (const { name, value } of headers) {
      if (getHeader(original, name) !== value) entry?.changes?.push({ label: `Response header: ${name}`, before: redactHeaders({ [name]: getHeader(original, name) || '(absent)' })[name], after: redactHeaders({ [name]: value })[name] });
    }
    const logged = requestIndexes.get(`${tabId}:${params.requestId}`);
    if (cors) logged?.diagnostics.push('CORS response headers were repaired before browser enforcement.');
  } catch (error) {
    logger.warn('Unable to patch response headers, continuing unchanged:', error);
    await continueUnchanged(tabId, params.requestId);
    updateRequestLog(tabId, params, 'continued', entry);
  }
  notifyLogChanged(tabId);
}

interface NetworkEvent {
  requestId: string;
  type?: string;
  request?: IRequestPausedParams['request'];
  response?: { status: number; headers: ProxyHeaderMap };
  redirectResponse?: { status: number; headers: ProxyHeaderMap };
  errorText?: string;
}

// Network reuses the request ID across redirects. Each hop gets its own selectable log row.
function handleNetworkEvent(tabId: number, session: IAdvancedProxySession, method: string, data: NetworkEvent) {
  const pending = session.networkRequests;
  const entry = pending.get(data.requestId);
  const response = data.redirectResponse ?? data.response;
  if (entry && response) {
    entry.status = response.status;
    entry.responseHeaders = redactHeaders(response.headers);
    entry.duration = Date.now() - entry.startedAt;
    entry.outcome = 'continued';
    notifyLogChanged(tabId);
  }
  if (method === 'Network.requestWillBeSent') {
    if (entry) pending.delete(data.requestId);
    if (session.observing && data.request && /^https?:\/\//i.test(data.request.url)) {
      recordRequest(tabId, {requestId: `network:${++nextNetworkEntry}`,
        request: data.request, resourceType: data.type}, [], data.requestId);
      notifyLogChanged(tabId);
    }
  } else if (entry && (method === 'Network.loadingFailed' || method === 'Network.loadingFinished')) {
    pending.delete(data.requestId);
    entry.duration = Date.now() - entry.startedAt;
    entry.outcome = method === 'Network.loadingFailed' ? 'failed' : 'continued';
    if (data.errorText) entry.diagnostics.push(data.errorText);
    notifyLogChanged(tabId);
  }
  finishNetworkCapture(tabId, session);
}

function finishNetworkCapture(tabId: number, session: IAdvancedProxySession) {
  if (!session.observing && !session.networkRequests.size && session.networkEnabled && !session.quickControls.disableCache) {
    void syncCapture(tabId, session).catch(error => logger.warn('Unable to finish passive capture:', error));
  }
}

function onDebuggerEvent(
  source: chrome.debugger.Debuggee & { sessionId?: string },
  method: string,
  params?: object,
) {
  const tabId = source.tabId;
  if (typeof tabId !== 'number' || !params || source.sessionId) return;
  if (method !== 'Fetch.requestPaused') {
    const session = sessions.get(tabId);
    if (session && (session.observing || session.networkRequests.size)
      && (method === 'Network.requestWillBeSent' || method === 'Network.responseReceived'
        || method === 'Network.loadingFailed' || method === 'Network.loadingFinished')) {
      handleNetworkEvent(tabId, session, method, params as NetworkEvent);
    }
    return;
  }
  return handleRequestPaused(tabId, params as IRequestPausedParams).catch(error => {
    logger.error('Advanced proxy request handler failed:', error);
    return continueUnchanged(tabId, (params as IRequestPausedParams).requestId).catch(() => undefined);
  });
}

function onDebuggerDetach(source: chrome.debugger.Debuggee, reason: string) {
  if (typeof source.tabId !== 'number') return;
  const pending = pendingConnections.get(source.tabId);
  if (pending && !pending.cleaningUp) pending.abort.abort();
  const stoppedSession = sessions.get(source.tabId);
  if (!pending?.cleaningUp && reason === 'canceled_by_user') pauseSavedRuleRuntime(source.tabId, stoppedSession?.origin || pending?.origin);
  sessions.get(source.tabId)?.abort.abort();
  sessions.delete(source.tabId);
  for (const key of redirectedRequests.keys()) if (key.startsWith(`${source.tabId}:`)) redirectedRequests.delete(key);
  void notifyStatus({
    tabId: source.tabId,
    recording: false,
    phase: reason === 'canceled_by_user' && !!(stoppedSession || pending) && !pending?.cleaningUp ? 'error' : 'disabled',
    origin: stoppedSession?.origin,
    error: reason === 'canceled_by_user' ? 'Chrome debugging was stopped by the user.' : undefined,
  });
}

function requiresCapture(session: IAdvancedProxySession, controls = session.quickControls): boolean {
  return controls.cors || controls.delayMs > 0 || controls.failure || cachedRules.some((rule) =>
    rule.enabled && rule.match.initiatorOrigins.some((origin) => origin === '*' || origin === session.origin));
}

// Serialize protocol changes. A rule edit, a popup toggle and navigation can arrive together.
function syncCapture(tabId: number, session: IAdvancedProxySession): Promise<void> {
  const run = (session.captureQueue || Promise.resolve()).catch(() => undefined).then(async () => {
    const command = async (method: string, params?: object) => {
      if (sessions.get(tabId) !== session) throw new Error('Proxy session ended.');
      if (params) await chrome.debugger.sendCommand({ tabId }, method, params);
      else await chrome.debugger.sendCommand({ tabId }, method);
      if (sessions.get(tabId) !== session) throw new Error('Proxy session ended.');
    };
    const intercept = requiresCapture(session);
    const observe = session.recording && !intercept;
    const bypass = session.quickControls.disableCache;
    if (!session.networkEnabled && (observe || bypass)) {
      await command('Network.enable');
      session.networkEnabled = true;
    }
    if (bypass !== session.bypassingCache) {
      await command('Network.setCacheDisabled', {cacheDisabled: bypass});
      session.bypassingCache = bypass;
    }
    if (intercept !== session.intercepting) {
      if (intercept) await command('Fetch.enable', {
        patterns: [{ urlPattern: '*', requestStage: 'Request' }, { urlPattern: '*', requestStage: 'Response' }],
      });
      else await command('Fetch.disable');
      session.intercepting = intercept;
    }
    session.observing = observe;
    // Let already-started passive requests finish across a switch to interception.
    if (session.networkEnabled && !observe && !bypass && !session.networkRequests.size) {
      await command('Network.disable');
      session.networkEnabled = false;
    }
    session.captureEnabled = observe || intercept;
  });
  session.captureQueue = run;
  return run;
}

async function refreshRuleCache() {
  const state = await ensureProxyAppState();
  cachedRules = effectiveRules(state);
  requestLogLimit = state.settings.requestLogLimit;
}

if (__TARGET__ === 'chrome') {
  chrome.debugger.onEvent.addListener(onDebuggerEvent);
  chrome.debugger.onDetach.addListener(onDebuggerDetach);
  chrome.tabs.onRemoved.addListener((tabId) => {
    const pending = pendingConnections.get(tabId);
    if (pending) { pending.closed = true; pending.abort.abort(); }
    logNotifications.cancel(tabId);
    sessions.get(tabId)?.abort.abort();
    sessions.delete(tabId);
    statuses.delete(tabId);
    requestLogs.delete(tabId);
    for (const key of redirectedRequests.keys()) if (key.startsWith(`${tabId}:`)) redirectedRequests.delete(key);
    for (const key of requestIndexes.keys()) {
      if (key.startsWith(`${tabId}:`)) requestIndexes.delete(key);
    }
  });
  browser.tabs.onUpdated.addListener((tabId, changeInfo) => {
    const session = sessions.get(tabId);
    if (!changeInfo.url) return;
    const pending = pendingConnections.get(tabId);
    if (pending) {
      let origin: string | undefined;
      try { origin = new URL(changeInfo.url).origin; } catch { /* Cancel unsupported navigation. */ }
      if (!pending.origin || pending.origin !== origin) {
        void disableAdvancedProxyTransport(tabId);
        return;
      }
    }
    if (!session) {
      const status = statuses.get(tabId);
      if (status?.phase === 'error') {
        let origin: string | undefined;
        try { origin = new URL(changeInfo.url).origin; } catch { /* Unsupported navigation clears the failed session. */ }
        if (status.origin !== origin) void notifyStatus({ tabId, phase: 'disabled' });
      }
      return;
    }
    try {
      if (new URL(changeInfo.url).origin !== session.origin) {
        void disableAdvancedProxyTransport(tabId);
      }
    } catch {
      void disableAdvancedProxyTransport(tabId);
    }
  });
  browser.storage.onChanged.addListener((changes, areaName) => {
    const value = changes[APP_STATE_KEY]?.newValue;
    if (areaName !== 'local' || !changes[APP_STATE_KEY]) return;
    if (!isProxyAppState(value)) {
      cachedRules = [];
      for (const tabId of new Set([...sessions.keys(), ...pendingConnections.keys()])) void disableAdvancedProxyTransport(tabId);
      return;
    }
    void applyCaptureRules(effectiveRules(value), value.settings.requestLogLimit)
      .catch(error => logger.warn('Unable to update request capture:', error));
  });
}

export async function applyCaptureRules(rules: IProxyRule[], limit: number): Promise<void> {
  cachedRules = rules;
  requestLogLimit = limit;
  await Promise.all([...sessions].map(async ([tabId, session]) => {
    const wasEnabled = session.captureEnabled;
    try {
      await syncCapture(tabId, session);
      if (sessions.get(tabId) === session && session.captureEnabled !== wasEnabled) {
        await notifyStatus({ ...getAdvancedProxyStatus(tabId), captureEnabled: session.captureEnabled });
      }
    } catch (error) {
      if (sessions.get(tabId) !== session) return;
      await disableAdvancedProxyTransport(tabId);
      throw error;
    }
  }));
}

export async function enableAdvancedProxy(
  tabId: number,
  options: { quickControls?: QuickControls; automatic?: boolean } = {},
): Promise<IAdvancedProxyStatus> {
  if (!options.automatic) resumeSavedRuleRuntime(tabId);
  const closing = disconnecting.get(tabId);
  if (closing) await closing;

  if (__TARGET__ !== 'chrome') {
    return { tabId, phase: 'error', error: 'Advanced proxy is currently available in Chrome only.' };
  }
  const pending = pendingConnections.get(tabId);
  if (pending) {
    const result = await pending.promise;
    if (result.phase !== 'connected') return result;
    return enableAdvancedProxy(tabId, options);
  }
  const connection: PendingConnection = {
    abort: new AbortController(), attached: false, closed: false, cleaningUp: false,
    promise: Promise.resolve({ tabId, phase: 'disabled' }),
  };
  // Register before the first asynchronous lookup, so stop/close/navigation can cancel it.
  pendingConnections.set(tabId, connection);
  connection.promise = Promise.resolve().then(() => connectAdvancedProxy(tabId, options, connection))
    .finally(() => { if (pendingConnections.get(tabId) === connection) pendingConnections.delete(tabId); });
  return connection.promise;
}

async function checkConnectionScope(tabId: number, connection: PendingConnection): Promise<void> {
  if (connection.abort.signal.aborted) throw new Error('Proxy connection cancelled.');
  const tab = await browser.tabs.get(tabId);
  const pendingUrl = (tab as browser.Tabs.Tab & { pendingUrl?: string }).pendingUrl;
  if (connection.abort.signal.aborted || (!tab.url && !pendingUrl) || new URL(pendingUrl || tab.url!).origin !== connection.origin) {
    connection.abort.abort();
    throw new Error('Proxy connection cancelled after navigation.');
  }
}

async function connectAdvancedProxy(tabId: number, options: { quickControls?: QuickControls; automatic?: boolean }, connection: PendingConnection): Promise<IAdvancedProxyStatus> {
  const quickControls = options.quickControls ? parseQuickControls(options.quickControls) : { ...EMPTY_QUICK_CONTROLS };
  const tab = await browser.tabs.get(tabId);
  if (connection.abort.signal.aborted) return { tabId, phase: 'disabled' };
  if (!tab.url && !(tab as browser.Tabs.Tab & { pendingUrl?: string }).pendingUrl) throw new Error('The active tab URL is unavailable.');
  const url = new URL((tab as browser.Tabs.Tab & { pendingUrl?: string }).pendingUrl || tab.url!);
  connection.origin = url.origin;
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Advanced proxy only supports HTTP and HTTPS tabs.');
  }
  const existing = sessions.get(tabId);
  if (existing) {
    if (existing.origin !== url.origin) return disableAdvancedProxyTransport(tabId);
    if (options.automatic && requiresCapture(existing)) {
      await syncCapture(tabId, existing);
      await notifyStatus({ ...getAdvancedProxyStatus(tabId), captureEnabled: true });
    }
    // An explicit start takes ownership of an already-running automatic session.
    if (!options.automatic && !options.quickControls) {
      existing.recording = true;
      await syncCapture(tabId, existing);
      await checkConnectionScope(tabId, connection);
      existing.startedByQuickControls = false;
      await notifyStatus({ ...getAdvancedProxyStatus(tabId), captureEnabled: true });
    }
    if (options.quickControls) return updateQuickControls(tabId, quickControls);
    return getAdvancedProxyStatus(tabId);
  }

  await notifyStatus({ tabId, phase: 'connecting', origin: url.origin, recording: !options.automatic && !options.quickControls, quickControls });
  try {
    await refreshRuleCache();
    await checkConnectionScope(tabId, connection);
    await chrome.debugger.attach({ tabId }, PROTOCOL_VERSION);
    connection.attached = true;
    await checkConnectionScope(tabId, connection);
    sessions.set(tabId, {
      abort: new AbortController(),
      captureEnabled: false, intercepting: false, observing: false, networkEnabled: false,
      bypassingCache: false, networkRequests: new Map(),
      recording: !options.automatic && !options.quickControls,
      startedByQuickControls: !!options.quickControls,
      origin: url.origin,
      quickControls,
    });
    const session = sessions.get(tabId)!;
    await syncCapture(tabId, session);
    await checkConnectionScope(tabId, connection);
    const status = { tabId, phase: 'connected', origin: url.origin, quickControls, captureEnabled: session.captureEnabled } satisfies IAdvancedProxyStatus;
    await notifyStatus(status);
    if (connection.abort.signal.aborted) return { tabId, phase: 'disabled' };
    return status;
  } catch (error) {
    connection.cleaningUp = true;
    const failedSession = sessions.get(tabId);
    failedSession?.abort.abort();
    sessions.delete(tabId);
    if (connection.attached && failedSession?.quickControls.disableCache) {
      await chrome.debugger.sendCommand({ tabId }, 'Network.setCacheDisabled', { cacheDisabled: false }).catch(() => undefined);
    }
    if (connection.attached) await chrome.debugger.detach({ tabId }).catch(() => undefined);
    if (connection.abort.signal.aborted) {
      const stopped = { tabId, phase: 'disabled' } satisfies IAdvancedProxyStatus;
      if (!connection.closed) await notifyStatus(stopped);
      return stopped;
    }
    const status = {
      tabId,
      phase: 'error',
      recording: !options.automatic && !options.quickControls,
      quickControls,
      origin: url.origin,
      error: error instanceof Error ? error.message : 'Unable to attach Chrome debugger.',
    } satisfies IAdvancedProxyStatus;
    await notifyStatus(status);
    return status;
  }
}

export async function updateQuickControls(tabId: number, value: unknown): Promise<IAdvancedProxyStatus> {
  const quickControls = parseQuickControls(value);
  const session = sessions.get(tabId);
  if (!session) throw new Error('Start a proxy session first.');
  if (session.startedByQuickControls && !hasActiveQuickControls(quickControls) && !hasRuntimeRules(cachedRules, session.origin)) {
    return disableAdvancedProxyTransport(tabId);
  }
  session.quickControls = quickControls;
  try {
    await syncCapture(tabId, session);
  } catch (error) {
    if (sessions.get(tabId) === session) await disableAdvancedProxyTransport(tabId);
    throw error;
  }
  const status = { tabId, phase: 'connected', origin: session.origin, quickControls, captureEnabled: session.captureEnabled } satisfies IAdvancedProxyStatus;
  await notifyStatus(status);
  return status;
}

async function disconnectTransport(tabId: number): Promise<IAdvancedProxyStatus> {
  const pending = pendingConnections.get(tabId);
  pending?.abort.abort();
  if (pending) pending.cleaningUp = true;
  const session = sessions.get(tabId);
  sessions.get(tabId)?.abort.abort();
  sessions.delete(tabId);
  for (const key of redirectedRequests.keys()) if (key.startsWith(`${tabId}:`)) redirectedRequests.delete(key);
  if (__TARGET__ === 'chrome') {
    if (session?.quickControls.disableCache) {
      await chrome.debugger.sendCommand({ tabId }, 'Network.setCacheDisabled', { cacheDisabled: false }).catch(() => undefined);
    }
    if (session || pending?.attached) await chrome.debugger.detach({ tabId }).catch(() => undefined);
  }
  const status = { tabId, phase: 'disabled' } satisfies IAdvancedProxyStatus;
  await notifyStatus(status);
  return status;
}

const disconnecting = new Map<number, Promise<IAdvancedProxyStatus>>();
export function disableAdvancedProxyTransport(tabId: number): Promise<IAdvancedProxyStatus> {
  const previous = disconnecting.get(tabId);
  if (previous) return previous;
  const operation = disconnectTransport(tabId).finally(() => {
    if (disconnecting.get(tabId) === operation) disconnecting.delete(tabId);
  });
  disconnecting.set(tabId, operation);
  return operation;
}

/** Stop recording and temporary changes; saved rules keep running. */
export async function disableAdvancedProxy(tabId: number): Promise<IAdvancedProxyStatus> {
  const starting = getAdvancedProxyStatus(tabId);
  if (starting.phase === 'connecting' && starting.recording === false
    && !(starting.quickControls && hasActiveQuickControls(starting.quickControls))) {
    // Cancel automatic preparation for this tab instead of immediately starting it again.
    pauseSavedRuleRuntime(tabId, starting.origin);
    await disableAdvancedProxyTransport(tabId);
    return getAdvancedProxyStatus(tabId);
  }
  const active = sessions.get(tabId);
  const saved = active && hasRuntimeRules(cachedRules, active.origin);
  if (active && saved && !hasActiveQuickControls(active.quickControls)) {
    active.recording = false;
    active.startedByQuickControls = false;
    await notifyStatus({ ...getAdvancedProxyStatus(tabId) });
    return getAdvancedProxyStatus(tabId);
  }
  await disableAdvancedProxyTransport(tabId);
  await ensureSavedRuleRuntime(tabId);
  return getAdvancedProxyStatus(tabId);
}

export function getAdvancedProxyStatus(tabId: number): IAdvancedProxyStatus {
  const status = statuses.get(tabId);
  const paused = pausedRuleOrigin(tabId);
  if (paused && status?.phase !== 'connected') return {
    tabId, origin: paused, phase: 'error', recording: false,
    error: 'Rule execution was stopped from the browser. Choose Retry to resume.',
  };
  return status || { tabId, phase: 'disabled' };
}

export function getRequestLog(tabId: number): IRequestLogEntry[] {
  return (requestLogs.get(tabId) || []).slice().reverse();
}

export function clearRequestLog(tabId: number): void {
  requestLogs.delete(tabId);
  const session = sessions.get(tabId);
  session?.networkRequests.clear();
  if (session) finishNetworkCapture(tabId, session);
  for (const key of requestIndexes.keys()) {
    if (key.startsWith(`${tabId}:`)) requestIndexes.delete(key);
  }
  notifyLogChanged(tabId);
}
