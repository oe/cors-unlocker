import { beforeEach, expect, it, vi } from 'vitest';
import browser from 'webextension-polyfill';
const state = vi.hoisted(() => ({ rules: [] as any[], profiles: [] as any[] }));
const approve = vi.hoisted(() => vi.fn());
vi.mock('../../src/background/sdk-approval', () => ({
  approveSdkOperation: approve, sdkApprovalInfo: vi.fn(), resolveSdkApproval: vi.fn(),
  runSdkOperation: (_tab: number, _origin: string, _label: string, execute: () => Promise<unknown>) => execute(),
}));
vi.mock('../../src/background/saved-rule-runtime', () => ({ reconcileSavedRuleRuntime: vi.fn(), reconcileSavedRuleTab: vi.fn(), retrySavedRuleTab: vi.fn() }));
vi.mock('../../src/background/rule-runtime-bridge', () => ({ resumeSavedRuleRuntime: vi.fn() }));
vi.mock('../../src/background/advanced-proxy', () => ({ getAdvancedProxyStatus: () => ({ phase: 'disabled' }), disableAdvancedProxyTransport: vi.fn(), clearRequestLog: vi.fn(), disableAdvancedProxy: vi.fn(), enableAdvancedProxy: vi.fn(), getRequestLog: vi.fn(), updateQuickControls: vi.fn() }));
vi.mock('../../src/common/storage', () => ({ getCurrentTabRule: vi.fn(), removeCurrentTabRule: vi.fn(), toggleRuleViaOrigin: vi.fn(), dataStorage: { getRules: async () => [] } }));
vi.mock('../../src/common/proxy-state', async importOriginal => {
  const actual = await importOriginal<typeof import('../../src/common/proxy-state')>();
  return { ...actual, ensureProxyAppState: async () => state, performProxyStateOperation: vi.fn(), updateProxyRule: vi.fn(), addProxyRule: vi.fn(), removeProxyRule: vi.fn() };
});
import { logger } from '../../src/common/logger';
import { sdkRuleResult } from '../../src/background/rule-approval';
import { resumeSavedRuleRuntime } from '../../src/background/rule-runtime-bridge';
import type { IProxyRule } from '../../src/common/proxy-state';
import { onRuntimeMessage } from '../../src/background/messaging';
import { addProxyRule, removeProxyRule, updateProxyRule, performProxyStateOperation } from '../../src/common/proxy-state';
const origin = 'https://app.example';
const sender = { url: origin + '/page', frameId: 0, tab: { id: 1 } };
const rule = { id: 'owned', name: 'Rule', urlPattern: '*', enabled: true, source: 'user', sdkOrigin: origin, createdAt: 1, updatedAt: 1, match: { initiatorOrigins: [origin], urlPattern: '*' }, actions: [{ type: 'block' }] };
const sdk = (method: string, data?: unknown, from = sender) => onRuntimeMessage({ type: 'sdkRequest', payload: { method, data, userActivated: true, supportsApproval: true } }, from);
beforeEach(() => {
  vi.clearAllMocks(); state.rules = [structuredClone(rule)]; state.profiles = [];
  approve.mockResolvedValue({ error: { type: 'user-cancel', message: 'Declined' } });
});
it('waits for approval before enabling CORS or managing general rules', async () => {
  for (const [method, data] of [['requestCors', {}], ['requestRule', { rule }], ['createRuleDraft', { rule }], ['enableRule', { id: 'owned' }], ['disableRule', { id: 'owned' }], ['deleteRule', { id: 'owned' }]] as const)
    expect(await sdk(method, data)).toMatchObject({ error: { type: 'user-cancel' } });
  expect(approve).toHaveBeenCalledTimes(6);
  for (const mutate of [addProxyRule, updateProxyRule, removeProxyRule, performProxyStateOperation]) expect(mutate).not.toHaveBeenCalled();
});
it('permits a one-time CORS request on a manual site rule and keeps general management owner-only', async () => {
  const cors = { ...rule, source: 'legacy-cors', id: 'cors', sdkOrigin: undefined,
    actions: [{ type: 'cors', allowCredentials: false }] };
  state.rules = [cors];
  await sdk('requestCors');
  expect(approve).toHaveBeenLastCalledWith(expect.objectContaining({ forceConfirmation: true }), expect.any(Function));
  expect(await sdk('deleteRule', { id: cors.id })).toMatchObject({ error: { type: 'invalid-request' } });
  approve.mockClear();
  vi.mocked(performProxyStateOperation).mockResolvedValueOnce({ ...state, rules: [] } as any);
  expect(await sdk('disableCors')).toMatchObject({ cors: { enabled: false } });
  expect(performProxyStateOperation).toHaveBeenCalledWith(expect.objectContaining({
    kind: 'siteCors', origin, enabled: false, expectedRule: cors,
  }));
  expect(approve).not.toHaveBeenCalled();
});
it('rejects manual and cross-origin rule IDs before approval', async () => {
  const log = vi.spyOn(logger, 'error');
  state.rules.push({ ...rule, id: 'manual', sdkOrigin: undefined });
  for (const method of ['requestRule', 'enableRule', 'disableRule', 'deleteRule']) {
    expect(await sdk(method, { id: 'manual', rule })).toMatchObject({ error: { type: 'invalid-request' } });
    expect(await sdk(method, { id: 'owned', rule }, { ...sender, url: 'https://other.example/page' })).toMatchObject({ error: { type: 'invalid-request' } });
  }
  expect(approve).not.toHaveBeenCalled();
  expect((await sdk('getStatus', { ruleId: 'manual' })).rule).toBeNull();
  expect(log).not.toHaveBeenCalled();
  log.mockRestore();
});
it('distinguishes paused groups from disabled rules in SDK status', async () => {
  state.profiles = [{ enabled: false, ruleIds: ['owned'] }];
  expect((await sdk('getStatus', { ruleId: 'owned' })).rule).toMatchObject({ enabled: false, ready: false, groupPaused: true });
  state.profiles[0].enabled = true;
  state.rules[0].enabled = false;
  const disabled = (await sdk('getStatus', { ruleId: 'owned' })).rule;
  expect(disabled).toMatchObject({ enabled: false, ready: false });
  expect(disabled.groupPaused).toBeUndefined();
});
it('explains the Chrome banner only for approvals that enable a debugger-based rule', async () => {
  const delay = { ...rule, actions: [{ type: 'delay', milliseconds: 250 }] };
  await sdk('requestRule', { rule: delay });
  expect(approve.mock.lastCall?.[0].info.usesDebugger).toBe(true);
  await sdk('createRuleDraft', { rule: delay });
  expect(approve.mock.lastCall?.[0].info.usesDebugger).toBe(false);
  await sdk('requestRule', { rule });
  expect(approve.mock.lastCall?.[0].info.usesDebugger).toBe(false);
  await sdk('requestCors');
  expect(approve.mock.lastCall?.[0].info.usesDebugger).toBe(false);
});

it('does not expose trust through SDK, options, or page runtime requests', async () => {
  const payload = { origin, tabId: 1, trusted: true };
  expect(await sdk('setSdkSiteTrust', payload)).toMatchObject({ error: { type: 'invalid-request' } });
  expect(await onRuntimeMessage({ type: 'setSdkSiteTrust', payload }, sender)).toBeUndefined();
  expect(await onRuntimeMessage({ type: 'setSdkSiteTrust', payload }, { url: browser.runtime.getURL('src/options/index.html') })).toMatchObject({ error: expect.stringContaining('only be changed') });
  expect(browser.storage.local.set).not.toHaveBeenCalled();
});
it('rejects setting trust when the popup target tab changed origin', async () => {
  vi.mocked(browser.tabs.get).mockResolvedValue({ id: 1, url: 'https://other.example' });
  expect(await onRuntimeMessage({ type: 'setSdkSiteTrust', payload: { origin, tabId: 1, trusted: true } }, { url: browser.runtime.getURL('src/popup/index.html') })).toMatchObject({ error: expect.stringContaining('active site changed') });
  expect(browser.storage.local.set).not.toHaveBeenCalled();
});
it('rejects iframe callers and oversized requests', async () => {
  expect(await sdk('disableCors', undefined, { ...sender, frameId: 2 })).toMatchObject({ error: { type: 'invalid-request' } });
  expect(await sdk('requestCors', { reason: 'x'.repeat(65_536) })).toMatchObject({ error: { type: 'invalid-request' } });
  expect(approve).not.toHaveBeenCalled();
});
it('marks credential access as sensitive even through raw response headers', async () => {
  await sdk('requestCors', { credentials: true });
  expect(approve.mock.calls.at(-1)?.[0].sensitive).toBe(true);
  await sdk('requestRule', { rule: { ...rule, actions: [{ type: 'setResponseHeaders', headers: { 'Access-Control-Allow-Credentials': 'true' } }] } });
  expect(approve.mock.calls.at(-1)?.[0].sensitive).toBe(true);
});
it('persists trust only after an explicit matching popup request', async () => {
  let access: unknown;
  vi.mocked(browser.tabs.get).mockResolvedValue({ id: 1, url: origin + '/page' });
  vi.mocked(browser.storage.local.get).mockImplementation(async () => ({ sdkSiteAccess: access }));
  vi.mocked(browser.storage.local.set).mockImplementation(async values => { access = values.sdkSiteAccess; });
  const result = await onRuntimeMessage({ type: 'setSdkSiteTrust', payload: { origin, tabId: 1, trusted: true } }, { url: browser.runtime.getURL('src/popup/index.html') + '?tabId=1' });
  expect(result).toMatchObject({ origin, trusted: true });
});

it('does not resume unrelated paused execution when creating a draft or disabling a rule', async () => {
  await sdkRuleResult({ ...rule, enabled: false } as IProxyRule, 1, origin);
  expect(resumeSavedRuleRuntime).not.toHaveBeenCalled();
});

it('forwards the approval contract without assuming old clients can wait', async () => {
  await onRuntimeMessage({ type: 'sdkRequest', payload: { method: 'requestCors', userActivated: true } }, sender);
  expect(approve.mock.calls.at(-1)?.[0].expiresAt).toBeLessThanOrEqual(Date.now() + 50_000);
  await sdk('requestCors');
  expect(approve.mock.calls.at(-1)?.[0].expiresAt).toBeUndefined();
});
it('labels replacement of an existing rule as an update', async () => {
  await sdk('requestRule', { id: 'owned', rule });
  expect(approve.mock.calls.at(-1)?.[0].info).toMatchObject({ title: 'Update this rule?', button: 'Update rule' });
});

it('does not log scenario files, local bindings or private preview snapshots, including failures', async () => {
  const { logger } = await import('../../src/common/logger');
  const debug = vi.spyOn(logger,'debug').mockImplementation(() => undefined);
  const error = vi.spyOn(logger,'error').mockImplementation(() => undefined);
  const canary = 'PRIVATE_SCENARIO_CANARY_8391';
  const payload = {kind:'importScenario',scenario:{name:canary},bindings:{b1:canary},expectedState:{rules:[{name:canary}]}};
  vi.mocked(performProxyStateOperation).mockRejectedValueOnce(new Error(canary));
  const result = await onRuntimeMessage({type:'proxyStateOperation',payload},{url:browser.runtime.getURL('src/options/index.html')});
  expect(JSON.stringify(result)).not.toContain(canary);
  expect(JSON.stringify(debug.mock.calls)).not.toContain(canary);
  expect(error.mock.calls.map(call => call.map(value => String(value)).join(' ')).join('\n')).not.toContain(canary);
  debug.mockRestore(); error.mockRestore();
});
