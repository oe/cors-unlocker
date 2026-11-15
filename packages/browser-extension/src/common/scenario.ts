/** Portable data, never a workspace backup or executable replay script. */
import { isProxyRule, type IProxyAction, type IProxyAppState, type IProxyRule } from './proxy-state';
import { BROWSER_TARGET, type BrowserTarget } from './capabilities';

export const SCENARIO_MAX_BYTES = 128 * 1024;
export const SCENARIO_ERROR = 'Invalid scenario package. Check version, limits and required fields.';
export const BINDING_ERROR = 'Complete every binding with a valid local test value. Wildcards and unresolved placeholders are not allowed.';
export const SCENARIO_FIREFOX_ERROR = 'This scenario requires Chrome synthetic responses or reasoned network failures. Firefox would contact upstream and preserve status or only cancel. Use an explicitly documented local server fixture instead.';
export const SCENARIO_WRITE_ERROR = 'Scenario operation failed. Reload and inspect the workspace before retrying.';
export function safeScenarioError(error: unknown): Error {
  const message = error instanceof Error ? error.message : '';
  return new Error([SCENARIO_ERROR, BINDING_ERROR, SCENARIO_WRITE_ERROR, 'Workspace changed. Preview the scenario again.', 'Scenario exceeds the current rule or group limit.', SCENARIO_FIREFOX_ERROR].includes(message) ? message : SCENARIO_WRITE_ERROR);
}
export type BindingKind = 'origin' | 'url' | 'headers' | 'body' | 'headerNames';
export interface ScenarioBinding { key: string; kind: BindingKind; default?: string }
export interface ScenarioRule {
  ref: string; enabled: boolean;
  match: { initiatorOrigins: string[]; urlPattern: string; methods?: string[]; resourceTypes?: string[] };
  actions: Record<string, unknown>[];
}
export interface ScenarioPackage {
  format: 'wireflip-scenario'; version: 1; name: string; purpose: string;
  prerequisites: string[]; steps: string[]; expected: string[];
  requirements: string[]; bindings: ScenarioBinding[]; rules: ScenarioRule[];
}
const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];
const kinds: BindingKind[] = ['origin', 'url', 'headers', 'body', 'headerNames'];
const requirements = ['synthetic-response', 'reasoned-network-failure', 'delay', 'browser-rules'];
const bad = () => new Error(SCENARIO_ERROR);
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
function keys(v: unknown, required: string[], optional: string[] = []): asserts v is Record<string, unknown> {
  if (!record(v) || required.some(k => !Object.hasOwn(v, k)) || Object.keys(v).some(k => ![...required, ...optional].includes(k))) throw bad();
}
function strings(v: unknown, max = 12): v is string[] { return Array.isArray(v) && v.length <= max && v.every(x => typeof x === 'string' && x.length > 0 && x.length <= 1600); }
const refKey = (v: unknown) => typeof v === 'string' ? /^\{\{(b\d+)\}\}$/.exec(v)?.[1] : undefined;
const hasPlaceholder = (v: string) => /[{}]/.test(v);
function requireBinding(value: unknown, kind: BindingKind, bindings: ScenarioBinding[]) {
  const key = refKey(value);
  if (!key || !bindings.some(b => b.key === key && b.kind === kind)) throw bad();
}
function actionRequirement(type: unknown) {
  return type === 'mockResponse' ? 'synthetic-response' : type === 'networkFailure' ? 'reasoned-network-failure' : type === 'delay' ? 'delay' : 'browser-rules';
}
function validateAction(action: unknown, bindings: ScenarioBinding[]) {
  if (!record(action)) throw bad();
  switch (action.type) {
    case 'mockResponse':
      keys(action, ['type', 'status', 'headers', 'body']);
      requireBinding(action.headers, 'headers', bindings); requireBinding(action.body, 'body', bindings);
      if (!isProxyActionNumber(action.status, 200, 599) || [204, 205, 304].includes(action.status as number)) throw bad();
      break;
    case 'setRequestHeaders': case 'setResponseHeaders':
      keys(action, ['type', 'headers']); requireBinding(action.headers, 'headers', bindings); break;
    case 'redirect': keys(action, ['type', 'url']); requireBinding(action.url, 'url', bindings); break;
    case 'cors':
      keys(action, ['type', 'allowCredentials', 'allowOrigin', 'allowMethods', 'allowHeaders']);
      requireBinding(action.allowHeaders, 'headerNames', bindings);
      if (typeof action.allowCredentials !== 'boolean' || !['*', 'initiator'].includes(action.allowOrigin as string)
        || !strings(action.allowMethods) || action.allowMethods.some(m => !methods.includes(m))) throw bad();
      break;
    case 'block': keys(action, ['type']); break;
    case 'delay': keys(action, ['type', 'milliseconds']); if (!isProxyActionNumber(action.milliseconds, 0, 30000)) throw bad(); break;
    case 'networkFailure': {
      keys(action, ['type', 'reason']);
      const candidate = dummyRule([{ type: action.type, reason: action.reason }]);
      if (!isProxyRule(candidate)) throw bad();
      break;
    }
    default: throw bad();
  }
}
const isProxyActionNumber = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
function dummyRule(actions: unknown[]): unknown {
  return { id: 'preview', name: 'Scenario rule', source: 'user', enabled: true, createdAt: 1, updatedAt: 1,
    match: { initiatorOrigins: ['http://localhost:3000'], urlPattern: 'http://localhost:3000/data' }, actions };
}

/** Errors never echo the untrusted file, binding, source name, or parser excerpt. */
export function parseScenario(text: string): ScenarioPackage {
  try {
    if (typeof text !== 'string' || new TextEncoder().encode(text).length > SCENARIO_MAX_BYTES) throw bad();
    const value: unknown = JSON.parse(text);
    keys(value, ['format', 'version', 'name', 'purpose', 'prerequisites', 'steps', 'expected', 'requirements', 'bindings', 'rules']);
    if (value.format !== 'wireflip-scenario' || value.version !== 1
      || typeof value.name !== 'string' || !value.name.trim() || value.name.length > 60
      || typeof value.purpose !== 'string' || !value.purpose.trim() || value.purpose.length > 1600
      || !strings(value.prerequisites) || !strings(value.steps) || !strings(value.expected)
      || !strings(value.requirements) || value.requirements.some(r => !requirements.includes(r))
      || !Array.isArray(value.bindings) || value.bindings.length > 120
      || !Array.isArray(value.rules) || !value.rules.length || value.rules.length > 20) throw bad();
    for (const binding of value.bindings) {
      keys(binding, ['key', 'kind'], ['default']);
      if (typeof binding.key !== 'string' || !/^b\d+$/.test(binding.key) || !kinds.includes(binding.kind as BindingKind)) throw bad();
      if (binding.default !== undefined && (typeof binding.default !== 'string' || !['body', 'headers', 'headerNames'].includes(binding.kind as string)
        || binding.default.length > 16384 || hasPlaceholder(binding.default) && binding.kind !== 'body' && binding.kind !== 'headers')) throw bad();
    }
    const bindings = value.bindings as unknown as ScenarioBinding[];
    if (new Set(bindings.map(b => b.key)).size !== bindings.length) throw bad();
    for (const rule of value.rules) {
      keys(rule, ['ref', 'enabled', 'match', 'actions']);
      if (typeof rule.ref !== 'string' || !/^r\d+$/.test(rule.ref) || typeof rule.enabled !== 'boolean') throw bad();
      keys(rule.match, ['initiatorOrigins', 'urlPattern'], ['methods', 'resourceTypes']);
      if (!strings(rule.match.initiatorOrigins, 8) || !rule.match.initiatorOrigins.length) throw bad();
      rule.match.initiatorOrigins.forEach(origin => requireBinding(origin, 'origin', bindings));
      requireBinding(rule.match.urlPattern, 'url', bindings);
      if (rule.match.methods !== undefined && (!strings(rule.match.methods) || rule.match.methods.some(m => !methods.includes(m)))) throw bad();
      if (rule.match.resourceTypes !== undefined && (!strings(rule.match.resourceTypes) || !rule.match.resourceTypes.length || rule.match.resourceTypes.some(t => !['Fetch', 'XHR'].includes(t)))) throw bad();
      if (!Array.isArray(rule.actions) || !rule.actions.length || rule.actions.length > 8) throw bad();
      rule.actions.forEach(a => validateAction(a, bindings));
    }
    const rules = value.rules as unknown as ScenarioRule[];
    if (new Set(rules.map(r => r.ref)).size !== rules.length) throw bad();
    const derived = [...new Set(rules.flatMap(r => r.actions.map(a => actionRequirement(a.type))))].sort();
    if (JSON.stringify([...new Set(value.requirements)].sort()) !== JSON.stringify(derived)) throw bad();
    return value as unknown as ScenarioPackage;
  } catch { throw bad(); }
}

/** Deliberately all-or-nothing URL rebinding. Never strip a query and broaden a match. */
export function isLocalScenarioUrl(value: string, originOnly = false): boolean {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
      && !url.username && !url.password && !/[\s*{}\\#]/.test(value)
      && (originOnly ? value === url.origin : value === url.href);
  } catch { return false; }
}
export function scenarioCapabilityError(pkg: ScenarioPackage, target: BrowserTarget = BROWSER_TARGET): string | undefined {
  if (target === 'firefox' && pkg.requirements.some(r => r === 'synthetic-response' || r === 'reasoned-network-failure'))
    return SCENARIO_FIREFOX_ERROR;
}
function resolveBinding(binding: ScenarioBinding, input: unknown): unknown {
  if (typeof input !== 'string' || input.length > (binding.kind === 'body' ? 16384 : 4096) || input.includes('{{')) throw new Error(BINDING_ERROR);
  if (binding.kind === 'origin' || binding.kind === 'url') {
    if (!isLocalScenarioUrl(input, binding.kind === 'origin')) throw new Error(BINDING_ERROR);
    return input;
  }
  if (binding.kind === 'body') return input;
  let json: unknown;
  try { json = JSON.parse(input); } catch { throw new Error(BINDING_ERROR); }
  if (binding.kind === 'headers') {
    if (!record(json) || Object.keys(json).length > 24 || Object.entries(json).some(([k, v]) => !safeHeaderName(k)
      || typeof v !== 'string' || v.length > 1024 || (k.toLowerCase() === 'content-type' && !/^(application\/json|text\/plain)(;\s*charset=utf-8)?$/i.test(v)))) throw new Error(BINDING_ERROR);
  } else if (!strings(json, 24) || json.some(k => /authorization|cookie|token|api.?key|secret|password|session|csrf|credential/i.test(k))) throw new Error(BINDING_ERROR);
  return json;
}
export function validateSharedScenario(pkg: ScenarioPackage): ScenarioPackage {
  const parsed = parseScenario(JSON.stringify(pkg));
  for (const binding of parsed.bindings) if (binding.default !== undefined) {
    resolveBinding(binding, binding.default);
    // User-authored synthetic defaults only. This recognizes common credentials, not arbitrary PII.
    if (/authorization|cookie|token|api.?key|secret|password|session|credential|bearer\s|eyJ[A-Za-z0-9_-]+\./i.test(binding.default)) throw new Error(BINDING_ERROR);
  }
  return parsed;
}
export function resolveScenario(pkgInput: ScenarioPackage, inputs: Record<string, string>, target: BrowserTarget = BROWSER_TARGET): Omit<IProxyRule, 'id' | 'createdAt' | 'updatedAt'>[] {
  const pkg = parseScenario(JSON.stringify(pkgInput));
  const capability = scenarioCapabilityError(pkg, target); if (capability) throw new Error(capability);
  const values = new Map(pkg.bindings.map(b => [b.key, resolveBinding(b, Object.hasOwn(inputs, b.key) ? inputs[b.key] : b.default)]));
  const get = (ref: unknown) => values.get(refKey(ref)!);
  return pkg.rules.map(rule => {
    const actions = rule.actions.map(action => {
      const resolved = { ...action };
      for (const field of ['headers', 'body', 'url', 'allowHeaders']) if (field in action) resolved[field] = get(action[field]);
      return resolved as unknown as IProxyAction;
    });
    const candidate = { ...dummyRule(actions) as IProxyRule, name: `Scenario ${rule.ref}`, enabled: rule.enabled,
      match: { ...rule.match, resourceTypes: rule.match.resourceTypes || ['Fetch', 'XHR'], caseSensitive: true, initiatorOrigins: rule.match.initiatorOrigins.map(ref => get(ref) as string), urlPattern: get(rule.match.urlPattern) as string } };
    if (!isProxyRule(candidate)) throw new Error(BINDING_ERROR);
    const { id: _id, createdAt: _created, updatedAt: _updated, ...input } = candidate;
    return input;
  });
}

/** No source free text, identifiers, URLs, header strings, body or settings cross this boundary. */
export function exportScenario(state: IProxyAppState, groupId: string): ScenarioPackage {
  const group = state.profiles.find(p => p.id === groupId);
  const selected = group && state.rules.filter(r => group.ruleIds.includes(r.id));
  if (!selected?.length || selected.length > 20) throw bad();
  const bindings: ScenarioBinding[] = [];
  const origins = new Map<string, string>();
  const bind = (kind: BindingKind) => { const key = `b${bindings.length + 1}`; bindings.push({ key, kind }); return `{{${key}}}`; };
  const rules: ScenarioRule[] = selected.map((rule, i) => ({ ref: `r${i + 1}`, enabled: rule.enabled,
    match: { initiatorOrigins: rule.match.initiatorOrigins.map(origin => { if (!origins.has(origin)) origins.set(origin, bind('origin')); return origins.get(origin)!; }),
      urlPattern: bind('url'), ...(rule.match.methods ? { methods: rule.match.methods } : {}), ...(rule.match.resourceTypes ? { resourceTypes: rule.match.resourceTypes } : {}) },
    actions: rule.actions.map(action => {
      switch (action.type) {
        case 'mockResponse': return { type: action.type, status: action.status, headers: bind('headers'), body: bind('body') };
        case 'setRequestHeaders': case 'setResponseHeaders': return { type: action.type, headers: bind('headers') };
        case 'redirect': return { type: action.type, url: bind('url') };
        case 'cors': return { type: action.type, allowCredentials: action.allowCredentials, allowOrigin: action.allowOrigin, allowMethods: action.allowMethods, allowHeaders: bind('headerNames') };
        case 'block': return { type: 'block' };
        case 'delay': return { type: 'delay', milliseconds: action.milliseconds };
        case 'networkFailure': return { type: 'networkFailure', reason: action.reason };
      }
    }),
  }));
  return parseScenario(JSON.stringify({ format: 'wireflip-scenario', version: 1, name: 'Shared local scenario',
    purpose: 'Reproduce a synthetic HTTP fault on a local test application',
    prerequisites: ['Use synthetic data only. Bind every origin and exact request URL to your own loopback server.', 'Supply new synthetic bodies and headers. Original values are intentionally absent.', 'Version 1 supports Fetch/XHR only, JSON or plain text bodies, Content-Type / Cache-Control / non-sensitive X- headers.'],
    steps: ['Review bindings and browser requirements', 'Save as a paused group, then explicitly enable the group', 'Exercise each bound request and inspect its actual response', 'Pause the group and request fresh data again'],
    expected: ['Only the selected rules affect the bound local pages', 'Pausing restores upstream responses; verify fresh data after stopping'],
    requirements: [...new Set(rules.flatMap(r => r.actions.map(a => actionRequirement(a.type))))].sort(), bindings, rules }));
}

/** Called only inside the existing queued writer; IDs and quotas use the latest state. */
export function importScenarioState(current: IProxyAppState, pkg: ScenarioPackage, inputs: Record<string, string>): IProxyAppState {
  const rules = resolveScenario(pkg, inputs);
  if (current.rules.length + rules.length > current.settings.maxRules || current.profiles.length >= 100) throw new Error('Scenario exceeds the current rule or group limit.');
  const used = new Set([...current.rules.map(r => r.id), ...current.profiles.map(p => p.id)]);
  const nextId = () => { let id = crypto.randomUUID(); let attempts = 0; while (used.has(id)) { if (++attempts > 10) throw bad(); id = crypto.randomUUID(); } used.add(id); return id; };
  const now = Date.now(); const imported = rules.map(rule => ({ ...rule, id: nextId(), createdAt: now, updatedAt: now }));
  const base = `Scenario · ${pkg.name}`.slice(0, 70); let name = base; let suffix = 2;
  while (current.profiles.some(p => p.name.toLowerCase() === name.toLowerCase())) name = `${base} (${suffix++})`;
  return { ...current, rules: [...current.rules, ...imported], profiles: [...current.profiles, { id: nextId(), name, enabled: false, ruleIds: imported.map(r => r.id),
    scenario: { version: 1, ruleRefs: Object.fromEntries(pkg.rules.map((r, i) => [r.ref, imported[i].id])) } }] };
}

/** A narrow allowlist avoids redirects, refresh/navigation, connection and credential headers. */
function safeHeaderName(name: string) {
  return /^(content-type|cache-control|x-[a-z0-9-]+)$/i.test(name)
    && !/authorization|cookie|token|api.?key|secret|password|session|csrf|credential/i.test(name);
}

/** Recheck before every queued write, including ordinary editor/group entry points. */
export function assertScenarioGroups(state: IProxyAppState, target: BrowserTarget = BROWSER_TARGET) {
  for (const group of state.profiles.filter(p => p.scenario)) {
    for (const rule of state.rules.filter(r => group.ruleIds.includes(r.id))) {
      if (!rule.match.caseSensitive || !rule.match.resourceTypes?.length || rule.match.resourceTypes.some(t => !['Fetch', 'XHR'].includes(t)) || !isLocalScenarioUrl(rule.match.urlPattern)
        || rule.match.initiatorOrigins.some(origin => !isLocalScenarioUrl(origin, true))) throw new Error(BINDING_ERROR);
      for (const action of rule.actions) {
        if (target === 'firefox' && ['mockResponse', 'networkFailure'].includes(action.type)) throw new Error(SCENARIO_ERROR);
        if (action.type === 'redirect' && !isLocalScenarioUrl(action.url)) throw new Error(BINDING_ERROR);
        if (['setRequestHeaders', 'setResponseHeaders', 'mockResponse'].includes(action.type)
          && 'headers' in action) resolveBinding({key:'b0',kind:'headers'}, JSON.stringify(action.headers));
        if (action.type === 'mockResponse') resolveBinding({key:'b0',kind:'body'}, action.body);
        if (action.type === 'cors') resolveBinding({key:'b0',kind:'headerNames'}, JSON.stringify(action.allowHeaders));
      }
    }
  }
}
