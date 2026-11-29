import { beforeEach, describe, expect, it, vi } from 'vitest';
import browser from 'webextension-polyfill';
import manifest from '../../src/manifest.json';
import type { IAdvancedProxyStatus } from '../../src/background/advanced-proxy';
import { migrateLegacyState } from '../../src/common/proxy-state';
import { EMPTY_QUICK_CONTROLS } from '../../src/common/quick-controls';

const action = { setIcon: vi.fn(), setTitle: vi.fn(), setBadgeText: vi.fn(), setBadgeBackgroundColor: vi.fn() };
const tab = { id: 1, url: 'https://app.example.test/' } as browser.Tabs.Tab;
let statuses: Map<number, IAdvancedProxyStatus>;
let toolbar: typeof import('../../src/background/toolbar-status');
beforeEach(async () => {
  vi.resetModules(); vi.clearAllMocks();
  Object.assign(browser, { action, i18n: { getUILanguage: () => 'en-US' } });
  for (const fn of Object.values(action)) fn.mockReset().mockResolvedValue(undefined);
  vi.mocked(browser.tabs.get).mockResolvedValue(tab);
  vi.mocked(browser.tabs.query).mockResolvedValue([tab]);
  vi.mocked(browser.storage.local.get).mockResolvedValue({ uiLanguage: 'en' });
  vi.mocked(browser.declarativeNetRequest.getSessionRules).mockResolvedValue([]);
  statuses = new Map();
  toolbar = await import('../../src/background/toolbar-status');
  toolbar.initializeToolbarStatus((tabId) => statuses.get(tabId) || { tabId, phase: 'disabled' });
  await toolbar.refreshAllToolbar();
  for (const fn of Object.values(action)) fn.mockClear();
});

describe('event-driven toolbar updates', () => {
  it('uses the matching toolbar palette for each phase and the original blue for saved rules', async () => {
    for (const phase of ['connecting', 'connected', 'error', 'disabled'] as const) {
      statuses.set(1, { tabId: 1, phase });
      await toolbar.refreshToolbarTab(1);
      const state = phase === 'disabled' || phase === 'connected' ? 'idle' : phase;
      const path = Object.fromEntries(Object.keys(manifest.icons).map(size => [size, `/icon/${state}/${size}.png`]));
      expect(action.setIcon).toHaveBeenLastCalledWith({ tabId: 1, path });
      expect(action.setIcon.mock.calls.at(-1)?.[0]).not.toHaveProperty('imageData');
    }
    vi.mocked(browser.declarativeNetRequest.getSessionRules).mockResolvedValue([{ id: 1, condition: { tabIds: [1] }, action: { type: 'block' } }]);
    statuses.set(1, { tabId: 1, phase: 'disabled' });
    await toolbar.refreshToolbarTab(1);
    expect(action.setIcon).toHaveBeenLastCalledWith({ tabId: 1, path: Object.fromEntries(Object.entries(manifest.icons).map(([size, file]) => [size, "/" + file])) });
    expect(action.setBadgeText).toHaveBeenLastCalledWith({ tabId: 1, text: '' });
  });
  it('updates the tooltip when controls change as recording and temporary changes vary', async () => {
    const status: IAdvancedProxyStatus = { tabId: 1, phase: 'connected', captureEnabled: false, quickControls: { ...EMPTY_QUICK_CONTROLS, disableCache: true } };
    statuses.set(1, status); await toolbar.refreshToolbarTab(1);
    expect(action.setTitle).toHaveBeenLastCalledWith({ tabId: 1, title: 'Wireflip\nTemporary changes active\nNot recording requests\nThis tab · temporary\n• Disable cache\n0 persistent rules enabled' });
    statuses.set(1, { ...status, captureEnabled: true, quickControls: { ...EMPTY_QUICK_CONTROLS, delayMs: 3000 } });
    await toolbar.refreshToolbarTab(1);
    expect(action.setTitle).toHaveBeenLastCalledWith({ tabId: 1, title: 'Wireflip\nRecording requests\nThis tab · temporary\n• Request delay: 3 s\n0 persistent rules enabled' });
    statuses.set(1, { ...status, captureEnabled: true, quickControls: { ...EMPTY_QUICK_CONTROLS } });
    await toolbar.refreshToolbarTab(1);
    expect(action.setTitle).toHaveBeenLastCalledWith({ tabId: 1, title: 'Wireflip\nRecording requests\n0 persistent rules enabled' });
    expect(action.setBadgeText.mock.calls.map(([details]) => details.text)).toEqual(['', 'REC', 'REC']);
  });
  it('returns to blue after stopping a connected tab while a persistent rule remains', async () => {
    vi.mocked(browser.declarativeNetRequest.getSessionRules).mockResolvedValue([{ id: 1, condition: { tabIds: [1] }, action: { type: 'block' } }]);
    statuses.set(1, { tabId: 1, phase: 'connected' }); await toolbar.refreshToolbarTab(1);
    expect(action.setBadgeText).toHaveBeenLastCalledWith({ tabId: 1, text: 'REC' });
    statuses.set(1, { tabId: 1, phase: 'disabled' }); await toolbar.refreshToolbarTab(1);
    expect(action.setBadgeText).toHaveBeenLastCalledWith({ tabId: 1, text: '' });
    expect(action.setBadgeBackgroundColor).toHaveBeenLastCalledWith({ tabId: 1, color: '#2563eb' });
    vi.mocked(browser.declarativeNetRequest.getSessionRules).mockResolvedValue([]); await toolbar.refreshToolbarTab(1);
    expect(action.setBadgeText).toHaveBeenLastCalledWith({ tabId: 1, text: '' });
  });
  it('restores every tab independently and never derives active rules from saved drafts', async () => {
    vi.mocked(browser.tabs.query).mockResolvedValue([tab, { id: 2, url: 'https://other.example.test/' } as browser.Tabs.Tab]);
    statuses.set(1, { tabId: 1, phase: 'connected', origin: new URL(tab.url!).origin });
    await toolbar.refreshAllToolbar();
    expect(action.setBadgeText).toHaveBeenCalledWith({ tabId: 1, text: 'REC' });
    expect(action.setBadgeText).toHaveBeenCalledWith({ tabId: 2, text: '' });
    expect(browser.storage.local.get).toHaveBeenLastCalledWith(['uiLanguage', 'proxyAppState']);
  });
  it('skips identical paints and updates tooltips when the language preference changes', async () => {
    await toolbar.refreshToolbarTab(1); expect(action.setIcon).not.toHaveBeenCalled();
    vi.mocked(browser.storage.local.get).mockResolvedValue({ uiLanguage: 'zh-CN' });
    await toolbar.refreshAllToolbar();
    expect(action.setTitle).toHaveBeenLastCalledWith({ tabId: 1, title: 'Wireflip\n未开启请求记录\n0 条持久规则已启用' });
  });
  it('does not paint a tab closed while asynchronous lookups are pending', async () => {
    let finish!: (tab: browser.Tabs.Tab) => void;
    vi.mocked(browser.tabs.get).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    statuses.set(1, { tabId: 1, phase: 'connected' });
    const pending = toolbar.refreshToolbarTab(1);
    await vi.waitFor(() => expect(finish).toBeDefined());
    toolbar.forgetToolbarTab(1); finish(tab); await pending;
    expect(action.setIcon).not.toHaveBeenCalled(); expect(action.setTitle).not.toHaveBeenCalled();
  });
  it('serializes native writes so a delayed connecting paint cannot replace a connected icon', async () => {
    let finish!: () => void;
    action.setIcon.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
    statuses.set(1, { tabId: 1, phase: 'connecting' });
    const connecting = toolbar.refreshToolbarTab(1);
    await vi.waitFor(() => expect(finish).toBeDefined());
    statuses.set(1, { tabId: 1, phase: 'connected' });
    const connected = toolbar.refreshToolbarTab(1);
    finish(); await connecting; await connected;
    expect(action.setBadgeText.mock.calls.map(([details]) => details.text)).toEqual(['…', 'REC']);
    expect(action.setTitle).toHaveBeenLastCalledWith({ tabId: 1, title: 'Wireflip\nRecording requests\n0 persistent rules enabled' });
  });
  it('recovers from native icon API failures without rejecting the proxy operation', async () => {
    statuses.set(1, { tabId: 1, phase: 'error' });
    action.setIcon.mockRejectedValueOnce(new Error('Native action failure'));
    await expect(toolbar.refreshToolbarTab(1)).resolves.toBeUndefined();
    await toolbar.refreshToolbarTab(1);
    expect(action.setIcon).toHaveBeenCalledTimes(2);
    expect(action.setBadgeText).toHaveBeenLastCalledWith({ tabId: 1, text: '!' });
  });
  it('refreshes paused group names and idle color independently from installed-rule counts', async () => {
    const state = migrateLegacyState([], {}, 1);
    state.rules = [{ id: 'header', name: 'Header', enabled: true, source: 'user', createdAt: 1, updatedAt: 1,
      match: { initiatorOrigins: ['https://app.example.test'], urlPattern: '*' }, actions: [{ type: 'setRequestHeaders', headers: { 'X-Test': 'yes' } }] }];
    state.profiles = [{ id: 'staging', name: 'Staging', enabled: false, ruleIds: ['header'] }];
    vi.mocked(browser.storage.local.get).mockResolvedValue({ uiLanguage: 'en', proxyAppState: state });
    await toolbar.refreshToolbarTab(1);
    expect(action.setBadgeText).toHaveBeenLastCalledWith({ tabId: 1, text: '' });
    expect(action.setTitle.mock.calls.at(-1)?.[0].title).toContain('• Staging');
    state.profiles[0].name = 'Local';
    await toolbar.refreshAllToolbar();
    expect(action.setTitle.mock.calls.at(-1)?.[0].title).toContain('• Local');
    vi.mocked(browser.declarativeNetRequest.getSessionRules).mockResolvedValue([{ id: 9, condition: { tabIds: [1] }, action: { type: 'block' } }]);
    await toolbar.refreshToolbarTab(1);
    expect(action.setBadgeText).toHaveBeenLastCalledWith({ tabId: 1, text: '' });
    expect(action.setBadgeBackgroundColor).toHaveBeenLastCalledWith({ tabId: 1, color: '#2563eb' });
  });

  it('repaints unchanged presentation after native tab state resets on reload', async () => {
    await toolbar.refreshToolbarTab(1);
    expect(action.setTitle).not.toHaveBeenCalled();
    await toolbar.invalidateToolbarTab(1);
    await toolbar.refreshToolbarTab(1);
    expect(action.setTitle).toHaveBeenCalledTimes(1);
    expect(action.setTitle.mock.calls[0][0].title).toContain('Not recording requests');
  });
  it('invalidates after an in-flight paint so reload cannot retain a stale cache entry', async () => {
    let finish!: () => void;
    action.setIcon.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
    statuses.set(1, { tabId: 1, phase: 'connected' });
    const first = toolbar.refreshToolbarTab(1);
    await vi.waitFor(() => expect(finish).toBeDefined());
    const invalidation = toolbar.invalidateToolbarTab(1);
    const refreshed = toolbar.refreshToolbarTab(1);
    finish(); await Promise.all([first, invalidation, refreshed]);
    expect(action.setIcon).toHaveBeenCalledTimes(2);
    expect(action.setBadgeText.mock.calls.map(([details]) => details.text)).toEqual(['REC', 'REC']);
  });

});
