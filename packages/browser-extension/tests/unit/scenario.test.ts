import { beforeEach, describe, expect, it, vi } from 'vitest';
import browser from 'webextension-polyfill';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { BINDING_ERROR, SCENARIO_ERROR, exportScenario, importScenarioState, isLocalScenarioUrl, parseScenario, resolveScenario, scenarioCapabilityError, validateSharedScenario, SCENARIO_WRITE_ERROR } from '../../src/common/scenario';
import { APP_STATE_KEY, effectiveRules, initializeProxyStateWriter, migrateLegacyState, performProxyStateOperation, type IProxyAppState } from '../../src/common/proxy-state';

const fixture = (file = 'stale-200') => parseScenario(readFileSync(path.resolve('../../examples/scenarios', `${file}.json`), 'utf8'));
const local = { b1: 'http://localhost:3000', b2: 'http://localhost:3000/scenario-api/data' };
const canary = 'SECRET_CANARY_984c';
describe('scenario format and conservative sharing', () => {
  it('uses a separate versioned data format and existing action validation', () => {
    const pkg = fixture();
    expect(resolveScenario(pkg, local, 'chrome')[0].actions[0]).toMatchObject({ type: 'mockResponse', status: 200 });
    expect(scenarioCapabilityError(pkg, 'firefox')).toContain('preserve status');
    expect(resolveScenario(fixture('slow-then-recover'), local, 'firefox')[0].actions[0].type).toBe('delay');
  });
  it('never exports source free text, secrets, query/userinfo, headers, bodies, ownership, IDs or workspace history', () => {
    const state = migrateLegacyState([], {}, 1);
    state.rules = [{ id: canary, name: canary, source: 'user', sdkOrigin: `https://${canary}.example`, enabled: true, createdAt: 1, updatedAt: 1,
      match: { initiatorOrigins: [`https://${canary}.example`], urlPattern: `https://user:${canary}@example.test/private?token=${canary}` },
      actions: [{ type: 'mockResponse', status: 200, headers: { Authorization: canary, Cookie: canary, 'Set-Cookie': canary, 'Proxy-Authorization': canary, 'X-API-Key': canary, 'X-Custom': canary }, body: `{"email":"${canary}","token":"${canary}"}` },
        { type: 'redirect', url: `https://x.test/?secret=${canary}` }, { type: 'setResponseHeaders', headers: { 'X-Any': canary } }] }];
    state.profiles = [{ id: canary, name: canary, enabled: true, ruleIds: [canary] }];
    const text = JSON.stringify(exportScenario(state, canary));
    for (const forbidden of [canary, 'settings', 'sdkOrigin', 'migration', 'Authorization', 'Cookie', 'X-Custom', 'private', 'user:']) expect(text).not.toContain(forbidden);
    expect(JSON.parse(text).bindings.map((b: {kind: string}) => b.kind)).toEqual(['origin', 'url', 'headers', 'body', 'url', 'headers']);
  });
  it.each([
    (p: any) => { p.version = 2; }, (p: any) => { p.settings = {}; }, (p: any) => { p.rules[0].sdkOrigin = canary; },
    (p: any) => { p.rules[0].actions[0].script = canary; }, (p: any) => { p.rules[0].match.urlPattern = '*'; },
    (p: any) => { p.bindings[0].default = 'http://localhost:3000'; }, (p: any) => { p.bindings.push(p.bindings[0]); },
    (p: any) => { p.rules.push(p.rules[0]); }, (p: any) => { p.requirements = []; },
    (p: any) => { p.rules[0].match.methods = [canary]; }, (p: any) => { p.rules[0].actions[0].status = 204; },
    (p: any) => { p.rules = Array.from({length: 21}, (_, i) => ({...p.rules[0], ref: `r${i}`})); },
    (p: any) => { p.name = canary.repeat(10000); },
  ])('rejects malformed, unknown and over-limit data without input excerpts', mutate => {
    const pkg = fixture(); mutate(pkg);
    expect(() => parseScenario(JSON.stringify(pkg))).toThrow(SCENARIO_ERROR);
    try { parseScenario(JSON.stringify(pkg)); } catch (e) { expect(String(e)).not.toContain(canary); }
  });
  it('does not echo invalid JSON into errors', () => {
    try { parseScenario(`{"secret":"${canary}`); } catch (e) { expect(String(e)).toBe(`Error: ${SCENARIO_ERROR}`); }
  });
  it.each(['*','https://production.example/data','http://0.0.0.0/data','http://127.0.0.2/data','http://localhost.evil.test/data','http://user:pass@localhost/data','http://localhost/data*','http://localhost/data#fragment','http://localhost/data#','http://localhost/{{b1}}','http://localhost/data\\foo'])('rejects nonlocal or expanded scope %s', url => {
    expect(isLocalScenarioUrl(url)).toBe(false);
    expect(() => resolveScenario(fixture(), {...local,b2:url},'chrome')).toThrow(BINDING_ERROR);
  });
  it('preserves an exact local query instead of widening it; requires origin-only page bindings', () => {
    expect(resolveScenario(fixture(), {...local,b2:'http://localhost:3000/data?sample=1'},'chrome')[0].match.urlPattern).toBe('http://localhost:3000/data?sample=1');
    expect(() => resolveScenario(fixture(), {...local,b1:'http://localhost:3000/page'},'chrome')).toThrow(BINDING_ERROR);
    expect(isLocalScenarioUrl('http://[::1]:3000/data')).toBe(true);
  });
  it.each(['Authorization','Cookie','Set-Cookie','Proxy-Authorization','X-API-Key','X-Auth-Token','Session-Key','X-Secret','Location','Refresh','Link','Host'])('requires safe synthetic replacements for %s', name => {
    expect(() => resolveScenario(fixture(),{...local,b3:JSON.stringify({[name]:canary})},'chrome')).toThrow(BINDING_ERROR);
  });
  it('validates bound headers and body limits through the existing rule validator', () => {
    for (const value of ['{"X-Test":"line\\r\\nbreak"}','[]',`{"X":${JSON.stringify('a'.repeat(2000))}}`])
      expect(() => resolveScenario(fixture(),{...local,b3:value},'chrome')).toThrow(BINDING_ERROR);
    expect(() => resolveScenario(fixture(),{...local,b4:'{{b1}}'},'chrome')).toThrow(BINDING_ERROR);
    expect(() => resolveScenario(fixture(),{...local,b4:'x'.repeat(16385)},'chrome')).toThrow(BINDING_ERROR);
  });
  it('does not allow active script/document loads, credential defaults or response-header redirects', () => {
    const pkg = fixture(); pkg.rules[0].match.resourceTypes = ['Document'];
    expect(() => parseScenario(JSON.stringify(pkg))).toThrow(SCENARIO_ERROR);
    expect(() => resolveScenario(fixture(),{...local,b3:'{"Content-Type":"text/html"}'},'chrome')).toThrow(BINDING_ERROR);
    const authored = fixture(); authored.bindings[3].default = '{"token":"fake-secret"}';
    expect(() => validateSharedScenario(authored)).toThrow(BINDING_ERROR);
    expect(validateSharedScenario(fixture())).toEqual(fixture());
  });
});

let stored: Record<string, any>;
beforeEach(() => {
  vi.restoreAllMocks(); initializeProxyStateWriter(); stored = { [APP_STATE_KEY]: migrateLegacyState([], {}, 1) };
  vi.mocked(browser.storage.local.get).mockImplementation(async () => structuredClone(stored));
  vi.mocked(browser.storage.local.set).mockImplementation(async values => { Object.assign(stored, structuredClone(values)); });
});
describe('atomic scenario imports through the existing writer', () => {
  const importIt = (expectedState: IProxyAppState = structuredClone(stored[APP_STATE_KEY])) => performProxyStateOperation({kind:'importScenario',scenario:fixture(),bindings:local,expectedState});
  it('appends a paused group with fresh IDs and no ownership/settings changes; repeated imports do not overwrite', async () => {
    const first = await importIt(); const original = structuredClone(first);
    const second = await importIt();
    expect(first.rules[0].sdkOrigin).toBeUndefined(); expect(effectiveRules(first)[0].enabled).toBe(false);
    expect(second.rules[0]).toEqual(original.rules[0]); expect(second.rules[1].id).not.toBe(first.rules[0].id);
    expect(second.profiles.map(p => p.name)).toEqual(['Scenario · Stale successful data','Scenario · Stale successful data (2)']);
    expect(second.settings).toEqual(original.settings); expect(second.schemaVersion).toBe(2);
  });
  it('rejects stale/concurrent previews and keeps concurrent edits', async () => {
    const snapshot = structuredClone(stored[APP_STATE_KEY]);
    const result = await Promise.allSettled([importIt(snapshot),importIt(snapshot)]);
    expect(result.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(stored[APP_STATE_KEY].rules).toHaveLength(1);
    await performProxyStateOperation({kind:'config',config:{debugMode:true}});
    await expect(importIt(snapshot)).rejects.toThrow('Workspace changed');
    expect(stored[APP_STATE_KEY].settings.debugMode).toBe(true);
  });
  it('enforces rule/group quotas and fails without partial mutation', async () => {
    await importIt(); stored[APP_STATE_KEY].settings.maxRules = 1;
    const before = structuredClone(stored[APP_STATE_KEY]);
    await expect(importIt()).rejects.toThrow('limit'); expect(stored[APP_STATE_KEY]).toEqual(before);
  });
  it('rolls back storage and runtime application failures, then accepts later operations', async () => {
    const before = structuredClone(stored[APP_STATE_KEY]);
    initializeProxyStateWriter(vi.fn().mockRejectedValueOnce(new Error('runtime failed')).mockResolvedValue(undefined));
    await expect(importIt()).rejects.toThrow(SCENARIO_WRITE_ERROR); expect(stored[APP_STATE_KEY]).toEqual(before);
    expect((await importIt()).rules).toHaveLength(1);
  });
  it('handles UUID collisions without corrupting existing records', () => {
    const current = importScenarioState(stored[APP_STATE_KEY],fixture(),local);
    vi.spyOn(crypto,'randomUUID').mockReturnValue(current.rules[0].id as `${string}-${string}-${string}-${string}-${string}`);
    expect(() => importScenarioState(current,fixture(),local)).toThrow(SCENARIO_ERROR);
    expect(current.rules).toHaveLength(1);
  });
  it('deletes only the selected group and its rules atomically', async () => {
    await importIt(); const before = await importIt();
    const after = await performProxyStateOperation({kind:'deleteScenario',id:before.profiles[0].id,expectedState:before});
    expect(after.rules).toEqual([before.rules[1]]); expect(after.profiles).toEqual([before.profiles[1]]);
  });
  it('ordinary scenario-group deletion removes paused rules instead of resuming them', async () => {
    const before = await importIt();
    const after = await performProxyStateOperation({kind:'removeGroup',id:before.profiles[0].id,expectedState:before});
    expect(after.rules).toEqual([]); expect(after.profiles).toEqual([]);
    const fresh = await importIt();
    await performProxyStateOperation({kind:'config',config:{debugMode:true}});
    await expect(performProxyStateOperation({kind:'removeGroup',id:fresh.profiles[0].id,expectedState:fresh})).rejects.toThrow('Workspace changed');
    expect(stored[APP_STATE_KEY].rules).toHaveLength(1);
  });
  it('rejects scope widening, header redirects and disabled exactness through the ordinary editor', async () => {
    const before = await importIt(); const id = before.rules[0].id;
    await expect(performProxyStateOperation({kind:'update',id,update:{},groupId:null})).rejects.toThrow(BINDING_ERROR);
    expect(stored[APP_STATE_KEY]).toEqual(before);
    for (const update of [{match:{...before.rules[0].match,urlPattern:'*'}},{match:{...before.rules[0].match,caseSensitive:false}},
      {actions:[{type:'mockResponse',status:302,headers:{Location:'https://external.test/'},body:''}]}]) {
      await expect(performProxyStateOperation({kind:'update',id,update} as any)).rejects.toThrow(BINDING_ERROR);
      expect(stored[APP_STATE_KEY]).toEqual(before);
    }
  });
  it('preserves existing state on a storage failure and enforces the group quota', async () => {
    const before = structuredClone(stored[APP_STATE_KEY]);
    vi.mocked(browser.storage.local.set).mockRejectedValueOnce(new Error('storage failed '+canary));
    await expect(importIt()).rejects.toThrow(SCENARIO_WRITE_ERROR); expect(stored[APP_STATE_KEY]).toEqual(before);
    stored[APP_STATE_KEY].profiles = Array.from({length:100},(_,i) => ({id:`g${i}`,name:`g${i}`,ruleIds:[],enabled:false}));
    await expect(importIt()).rejects.toThrow('limit'); expect(stored[APP_STATE_KEY].rules).toEqual([]);
  });
});
