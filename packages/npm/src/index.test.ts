// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { intercept, isEnabled } from './index';

function mockBridge(handler: (request: any) => { data?: unknown; error?: unknown }) {
  return vi.spyOn(window, 'postMessage').mockImplementation((message: any) => {
    if (message?.type !== 'wireflip:sdk-request') return;
    const result = handler(message);
    queueMicrotask(() => window.dispatchEvent(new MessageEvent('message', {
      source: window,
      data: {
        type: 'wireflip:sdk-response',
        clientId: message.clientId,
        id: message.id,
        ...result,
      },
    })));
  });
}

afterEach(() => vi.restoreAllMocks());

describe('Wireflip SDK', () => {
  it('connects and exposes the origin-scoped v2 capabilities', async () => {
    mockBridge(() => ({
      data: {
        origin: 'https://app.example.com',
        capabilities: {
          protocolVersion: 2,
          product: 'Wireflip',
          browser: 'chrome',
          cors: true,
          draftRules: true,
          workspace: true,
          advancedMode: 'user-initiated',
          interception: {
            responseMock: 'synthetic',
            preflight: 'synthetic',
            networkFailure: 'reasoned',
            resourceTypes: 'distinct-fetch-xhr',
          },
        },
      },
    }));

    const session = await intercept.connect();
    expect(session.origin).toBe('https://app.example.com');
    expect(session.capabilities.advancedMode).toBe('user-initiated');
    expect(session.capabilities.interception.responseMock).toBe('synthetic');
  });

  it('uses the session bridge for CORS and safe rule drafts', async () => {
    const methods: string[] = [];
    mockBridge((request) => {
      methods.push(request.method);
      if (request.method === 'connect') return { data: {
        origin: 'https://app.example.com',
        capabilities: {
          protocolVersion: 2,
          product: 'Wireflip',
          browser: 'chrome',
          cors: true,
          draftRules: true,
          workspace: true,
          advancedMode: 'user-initiated',
          interception: {
            responseMock: 'synthetic',
            preflight: 'synthetic',
            networkFailure: 'reasoned',
            resourceTypes: 'distinct-fetch-xhr',
          },
        },
      } };
      if (request.method === 'requestCors') return { data: {
        origin: 'https://app.example.com',
        cors: { enabled: true, credentials: false },
        advancedMode: 'disabled',
      } };
      return { data: { id: 'draft-1', enabled: false, workspaceOpened: false } };
    });

    const session = await intercept.connect();
    expect((await session.requestCors({ reason: 'Preview API' })).cors.enabled).toBe(true);
    expect(await session.createRuleDraft({
      name: 'Slow API',
      urlPattern: 'https://api.example.com/*',
      actions: [{ type: 'delay', milliseconds: 800 }],
    }, { openWorkspace: false })).toMatchObject({ id: 'draft-1', enabled: false });
    expect(methods).toEqual(['connect', 'requestCors', 'createRuleDraft']);
  });

  it('maps bridge failures to typed errors', async () => {
    mockBridge(() => ({ error: { type: 'user-cancel', message: 'Declined' } }));
    await expect(intercept.connect()).rejects.toMatchObject({
      name: 'InterceptError',
      type: 'user-cancel',
      message: 'Declined',
    });
  });
});

it('requires activation support and preserves typed approval cancellation', async () => {
  const bridge = mockBridge(request => request.method === 'connect' ? { data: { origin: 'https://app.example', capabilities: { ruleActivation: true } } } : { error: { type: 'user-cancel', message: 'Declined' } });
  const session = await intercept.connect();
  await expect(session.requestRule({ name: 'Mock', urlPattern: '*', actions: [{ type: 'block' }] })).rejects.toMatchObject({ type: 'user-cancel' });
  expect(bridge.mock.calls.some(([request]) => (request as any).method === 'requestRule')).toBe(true);
});
it('does not ask an older extension to activate a rule', async () => {
  const bridge = mockBridge(() => ({ data: { origin: 'https://app.example', capabilities: { protocolVersion: 2 } } }));
  const session = await intercept.connect();
  await expect(session.requestRule({ name: 'Block', urlPattern: '*', actions: [{ type: 'block' }] })).rejects.toThrow('Update Wireflip');
  expect(bridge.mock.calls).toHaveLength(1);
});

it('manages owned rules through capability-checked bridge methods', async () => {
  const calls: unknown[] = [];
  mockBridge(request => {
    calls.push({ method: request.method, payload: request.payload });
    return request.method === 'connect'
      ? { data: { origin: 'https://app.example', capabilities: { ruleManagement: true } } }
      : { data: { id: request.payload.id, enabled: request.method === 'enableRule', deleted: request.method === 'deleteRule' } };
  });
  const session = await intercept.connect();
  expect(await session.disableRule('owned')).toMatchObject({ id: 'owned', enabled: false });
  expect(await session.enableRule('owned')).toMatchObject({ enabled: true });
  expect(await session.deleteRule('owned')).toMatchObject({ deleted: true });
  expect(calls).toContainEqual({ method: 'disableRule', payload: { id: 'owned' } });
});
it('does not send management requests to older extensions', async () => {
  const bridge = mockBridge(() => ({ data: { origin: 'https://app.example', capabilities: {} } }));
  const session = await intercept.connect();
  await expect(session.disableRule('owned')).rejects.toThrow('Update Wireflip');
  expect(bridge.mock.calls).toHaveLength(1);
});

it('advertises the native approval waiting contract on mutation requests', async () => {
  const bridge = mockBridge(request => request.method === 'connect'
    ? { data: { origin: 'https://app.example', capabilities: {} } }
    : { data: { cors: { enabled: false } } });
  const session = await intercept.connect();
  await session.disableCors();
  expect(bridge.mock.calls.at(-1)?.[0]).toMatchObject({ method: 'disableCors', approvalProtocol: 1 });
});

it('detects an installed extension when isAvailable is used as a callback', async () => {
  mockBridge(() => ({ data: { origin: location.origin, capabilities: {} } }));
  const { isAvailable } = intercept;
  expect(await isAvailable()).toBe(true);
});

it('opens the Firefox listing directly', () => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla Firefox/140.0');
  const open = vi.spyOn(window, 'open').mockReturnValue(null);
  intercept.openStorePage();
  expect(open).toHaveBeenCalledWith('https://addons.mozilla.org/en-US/firefox/addon/cors-unlocker/', '_blank', 'noopener,noreferrer');
});

it('reads legacy CORS status with one handshake and propagates status failures', async () => {
  const methods: string[] = [];
  mockBridge(request => {
    methods.push(request.method);
    return request.method === 'connect'
      ? { data: { origin: location.origin, capabilities: {} } }
      : { error: { type: 'communication-failed', message: 'Connection lost' } };
  });
  await expect(isEnabled()).rejects.toMatchObject({ type: 'communication-failed' });
  expect(methods).toEqual(['connect', 'getStatus']);
});
