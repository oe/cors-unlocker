import browser from 'webextension-polyfill';
import { getSiteAccess, updateSiteAccess } from '@/common/sdk-access';
import type { IProxyAction } from '@/common/proxy-state';

export interface SdkApprovalInfo {
  origin: string;
  title: string;
  button: string;
  name: string;
  pattern?: string;
  actions: IProxyAction[];
  reason?: string;
  credentials?: boolean;
  usesDebugger?: boolean;
}
type Pending = {
  id: string; tabId: number; requesterOrigin: string; info: SdkApprovalInfo;
  windowId?: number; expiresAt: number; committing?: boolean; timer: ReturnType<typeof setTimeout>;
  execute: () => Promise<unknown>; finish: (result: unknown) => void;
};
const pending = new Map<string, Pending>();
const completedLabels: Record<string, string> = {
  'Enable CORS?': 'CORS enabled', 'Disable CORS?': 'CORS disabled',
  'Create this rule draft?': 'Rule draft created', 'Enable this rule?': 'Rule enabled',
  'Update this rule?': 'Rule updated', 'Disable this rule?': 'Rule disabled', 'Delete this rule?': 'Rule deleted',
};
export function sdkApprovalInfo(id: string) {
  const request = pending.get(id);
  if (!request) throw new Error('This approval request has expired.');
  return request.info;
}
function finish(request: Pending, result: unknown) {
  if (!pending.delete(request.id)) return;
  clearTimeout(request.timer);
  request.finish(result);
  if (request.windowId !== undefined) void browser.windows.remove(request.windowId).catch(() => undefined);
}
async function openApprovalWindow(id: string, parentWindowId?: number) {
  const popup: browser.Windows.CreateCreateDataType = {
    url: browser.runtime.getURL('src/approve/index.html') + '?id=' + encodeURIComponent(id),
    type: 'popup', width: 520, height: 660,
  };
  const parent = parentWindowId === undefined ? undefined : await browser.windows.get(parentWindowId).catch(() => undefined);
  if (parent && parent.state !== 'minimized' && parent.left !== undefined && parent.top !== undefined
      && parent.width && parent.height) {
    const width = Math.min(520, parent.width);
    const height = Math.min(660, parent.height);
    return browser.windows.create({ ...popup, width, height,
      left: parent.left + Math.round((parent.width - width) / 2),
      top: parent.top + Math.round((parent.height - height) / 2),
    }).catch(() => browser.windows.create(popup));
  }
  return browser.windows.create(popup);
}

async function checkPage(tabId: number, origin: string) {
  const tab = await browser.tabs.get(tabId);
  if (!tab.url || new URL(tab.url).origin !== origin) throw new Error('The requesting page has changed. Try again from that page.');
}
export async function runSdkOperation<T>(tabId: number, origin: string, label: string, execute: () => Promise<T>) {
  await checkPage(tabId, origin);
  const result = await execute();
  // An audit write must not turn a completed mutation into an apparent failure.
  await updateSiteAccess(origin, { lastOperation: { label, at: Date.now() } }).catch(() => undefined);
  return result;
}
export async function approveSdkOperation(options: {
  tabId: number; parentWindowId?: number; requesterOrigin: string; info: SdkApprovalInfo;
  userActivated: boolean; expiresAt?: number; supportsApproval?: boolean; sensitive?: boolean; forceConfirmation?: boolean;
}, execute: () => Promise<unknown>): Promise<unknown> {
  const { tabId, requesterOrigin, info } = options;
  const run = () => runSdkOperation(tabId, requesterOrigin, completedLabels[info.title] || info.title, execute);
  const access = await getSiteAccess(info.origin);
  if (access.trusted && !options.sensitive && !options.forceConfirmation) return run();
  // Older clients stop listening after 5s for general rule requests. Never leave
  // an approval executable after that client has already reported a timeout.
  if (options.supportsApproval === false) return { error: { type: 'invalid-request', message: 'This website needs wireflip SDK 2.1.0 or newer to request approval. Ask the website developer to update it, or manage rules in Wireflip.' } };
  if (!options.userActivated) return { error: { type: 'invalid-request', message: 'Request a change from a click or keyboard action on this page.' } };
  if ([...pending.values()].some(request => request.tabId === tabId)) throw new Error('An approval is already open for this tab.');
  const expiresAt = Math.min(options.expiresAt ?? Infinity, Date.now() + 120_000);
  const remaining = expiresAt - Date.now();
  if (remaining <= 0) return { error: { type: 'user-cancel', message: 'Approval expired.' } };
  const id = crypto.randomUUID();
  return new Promise(resolve => {
    const request: Pending = { id, tabId, requesterOrigin, info, expiresAt, execute: run, finish: resolve,
      timer: setTimeout(() => finish(request, { error: { type: 'user-cancel', message: 'Approval expired.' } }), remaining) };
    pending.set(id, request);
    void openApprovalWindow(id, options.parentWindowId).then(window => {
      if (!pending.has(id)) { if (window.id !== undefined) void browser.windows.remove(window.id); return; }
      request.windowId = window.id;
    }).catch(error => finish(request, { error: { type: 'communication-failed', message: String(error) } }));
  });
}
export async function resolveSdkApproval(id: string, accepted: boolean) {
  const request = pending.get(id);
  if (!request) throw new Error('This approval request has expired.');
  if (request.committing) throw new Error('This operation is already being applied.');
  if (Date.now() >= request.expiresAt) {
    finish(request, { error: { type: 'user-cancel', message: 'Approval expired.' } });
    return;
  }
  if (!accepted) { finish(request, { error: { type: 'user-cancel', message: 'The user declined the request.' } }); return; }
  request.committing = true;
  clearTimeout(request.timer);
  try { finish(request, await request.execute()); }
  catch (error) { finish(request, { error: { type: 'invalid-request', message: error instanceof Error ? error.message : String(error) } }); }
}
browser.windows.onRemoved.addListener(windowId => {
  for (const request of pending.values()) if (request.windowId === windowId && !request.committing)
    finish(request, { error: { type: 'user-cancel', message: 'The approval window was closed.' } });
});
browser.tabs.onRemoved.addListener(tabId => {
  for (const request of pending.values()) if (request.tabId === tabId && !request.committing)
    finish(request, { error: { type: 'user-cancel', message: 'The requesting tab was closed.' } });
});

browser.tabs.onUpdated.addListener((tabId, change) => {
  if (change.status !== 'loading') return;
  for (const request of pending.values()) if (request.tabId === tabId && !request.committing)
    finish(request, { error: { type: 'user-cancel', message: 'The requesting page navigated away.' } });
});
