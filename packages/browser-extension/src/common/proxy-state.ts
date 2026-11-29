import browser from 'webextension-polyfill';
import type { IRuleItem } from '@/types';
import { HTTP_TOKEN, isHttpOrigin, isHttpUrl } from './validation';
import { RESOURCE_TYPES } from './request-match';
import { BINDING_ERROR, assertScenarioGroups, importScenarioState, safeScenarioError, type ScenarioPackage } from './scenario';

export const APP_STATE_KEY = 'proxyAppState';
export const LEGACY_BACKUP_KEY = 'legacyBackupV1';
export const LEGACY_RULES_KEY = 'allowedOrigins';
export const LEGACY_CONFIG_KEY = 'extConfig';
export const CURRENT_SCHEMA_VERSION = 2 as const;

export interface ICorsAction {
  type: 'cors';
  allowCredentials: boolean;
  allowOrigin: '*' | 'initiator';
  allowMethods: string[];
  allowHeaders: string[];
}

export type ProxyHeaderMap = Record<string, string>;

export type IProxyAction = ICorsAction
  | { type: 'setRequestHeaders'; headers: ProxyHeaderMap }
  | { type: 'setResponseHeaders'; headers: ProxyHeaderMap }
  | { type: 'redirect'; url: string }
  | { type: 'block' }
  | {
    type: 'mockResponse';
    status: number;
    headers: ProxyHeaderMap;
    body: string;
  }
  | { type: 'delay'; milliseconds: number }
  | { type: 'networkFailure'; reason: string };

export interface IProxyRule {
  id: string;
  name: string;
  enabled: boolean;
  source: 'legacy-cors' | 'user';
  legacyRuleId?: number;
  /** Only the extension assigns ownership; matching a site alone grants no SDK access. */
  sdkOrigin?: string;
  match: {
    initiatorOrigins: string[];
    urlPattern: string;
    methods?: string[];
    resourceTypes?: string[];
    /** Scenario bindings preserve path/query case; older rules retain case-insensitive glob behavior. */
    caseSensitive?: boolean;
  };
  actions: IProxyAction[];
  createdAt: number;
  updatedAt: number;
}

export interface IProxySettings {
  advancedModeDefault: boolean;
  redactSensitiveHeaders: boolean;
  requestLogLimit: number;
  dftEnableCredentials: boolean;
  debugMode: boolean;
  maxRules: number;
  autoCleanupDays: number;
}

export interface IProxyProfile {
  id: string;
  name: string;
  enabled: boolean;
  ruleIds: string[];
  /** Optional v1 provenance, not a new global storage schema or a workspace backup. */
  scenario?: { version: 1; ruleRefs: Record<string, string> };
}

/** Stored profiles are presented as rule groups. A group never starts a tab session. */
export function ruleGroup(ruleId: string, profiles: IProxyProfile[]): IProxyProfile | undefined {
  return profiles.find((profile) => profile.ruleIds.includes(ruleId));
}

export function isRuleEnabled(rule: IProxyRule, profiles: IProxyProfile[]): boolean {
  return rule.enabled && !profiles.some((profile) => !profile.enabled && profile.ruleIds.includes(rule.id));
}

/** Apply the group gate without changing the remembered individual switches. */
export function effectiveRules(state: Pick<IProxyAppState, 'rules' | 'profiles'>): IProxyRule[] {
  const paused = new Set(state.profiles.filter((profile) => !profile.enabled).flatMap((profile) => profile.ruleIds));
  return state.rules.map((rule) => paused.has(rule.id) ? { ...rule, enabled: false } : rule);
}

export interface IProxyAppState {
  schemaVersion: typeof CURRENT_SCHEMA_VERSION;
  settings: IProxySettings;
  profiles: IProxyProfile[];
  rules: IProxyRule[];
  migration: {
    source: 'fresh-install' | 'cors-unlocker-v1';
    migratedAt: number;
  };
}

export interface ILegacyBackup {
  schemaVersion: 1;
  capturedAt: number;
  allowedOrigins: unknown;
  extConfig: unknown;
}

const DEFAULT_METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'];

function parseHeaderList(value?: string): string[] {
  return (value || '')
    .split(',')
    .map((header) => header.trim())
    .filter(Boolean);
}

export function legacyRuleToProxyRule(rule: IRuleItem): IProxyRule {
  return {
    id: `legacy-cors-${rule.id}`,
    name: `CORS · ${rule.origin}`,
    enabled: !rule.disabled,
    source: 'legacy-cors',
    legacyRuleId: rule.id,
    match: {
      initiatorOrigins: [rule.origin],
      urlPattern: '*',
    },
    actions: [{
      type: 'cors',
      allowCredentials: !!rule.credentials,
      allowOrigin: rule.credentials ? 'initiator' : '*',
      allowMethods: DEFAULT_METHODS,
      allowHeaders: parseHeaderList(rule.extraHeaders),
    }],
    createdAt: rule.createdAt,
    updatedAt: rule.updatedAt,
  };
}

export function migrateLegacyState(
  legacyRules: IRuleItem[],
  legacyConfig: Record<string, unknown>,
  now = Date.now(),
): IProxyAppState {
  const rules = legacyRules.map(legacyRuleToProxyRule);
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    settings: {
      advancedModeDefault: false,
      redactSensitiveHeaders: true,
      requestLogLimit: 500,
      dftEnableCredentials: typeof legacyConfig.dftEnableCredentials === 'boolean'
        ? legacyConfig.dftEnableCredentials
        : false,
      debugMode: typeof legacyConfig.debugMode === 'boolean'
        ? legacyConfig.debugMode
        : false,
      maxRules: typeof legacyConfig.maxRules === 'number'
        ? legacyConfig.maxRules
        : 100,
      autoCleanupDays: typeof legacyConfig.autoCleanupDays === 'number'
        ? legacyConfig.autoCleanupDays
        : 30,
    },
    profiles: rules.length > 0 ? [{
      id: 'migrated-cors-rules',
      name: 'Migrated CORS rules',
      enabled: true,
      ruleIds: rules.map((rule) => rule.id),
    }] : [],
    rules,
    migration: {
      source: rules.length > 0 || Object.keys(legacyConfig).length > 0
        ? 'cors-unlocker-v1'
        : 'fresh-install',
      migratedAt: now,
    },
  };
}

export function isProxyAppState(value: unknown): value is IProxyAppState {
  if (!value || typeof value !== 'object') return false;
  const state = value as Partial<IProxyAppState>;
  if (state.schemaVersion !== CURRENT_SCHEMA_VERSION || !isSettings(state.settings)
    || !Array.isArray(state.rules) || !state.rules.every(isProxyRule)) return false;
  const ruleIds = new Set(state.rules.map(rule => rule.id));
  return ruleIds.size === state.rules.length
    && new Set(state.rules.filter((rule) => rule.source === 'legacy-cors').map((rule) => rule.legacyRuleId)).size
      === state.rules.filter((rule) => rule.source === 'legacy-cors').length
    && Array.isArray(state.profiles)
    && state.profiles.every((profile) => !!profile
      && typeof profile === 'object'
      && typeof profile.id === 'string' && profile.id.length > 0
      && typeof profile.name === 'string' && profile.name.trim().length > 0 && profile.name.length <= 80
      && typeof profile.enabled === 'boolean'
      && (profile.scenario === undefined || (!!profile.scenario && profile.scenario.version === 1
        && !!profile.scenario.ruleRefs && typeof profile.scenario.ruleRefs === 'object'
        && !Array.isArray(profile.scenario.ruleRefs)
        && Object.entries(profile.scenario.ruleRefs).every(([ref, id]) => /^r\d+$/.test(ref)
          && typeof id === 'string')))
      && isStringArray(profile.ruleIds)
      && profile.ruleIds.every((id) => ruleIds.has(id)))
    && state.profiles.length <= 100
    && new Set(state.profiles.map((profile) => profile.id)).size === state.profiles.length
    && new Set(state.profiles.flatMap((profile) => profile.ruleIds)).size === state.profiles.flatMap((profile) => profile.ruleIds).length
    && !!state.migration
    && typeof state.migration === 'object'
    && (state.migration.source === 'fresh-install'
      || state.migration.source === 'cors-unlocker-v1')
    && isFiniteNumber(state.migration.migratedAt);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isHeaderMap(value: unknown): value is ProxyHeaderMap {
  return !!value
    && typeof value === 'object'
    && !Array.isArray(value)
    && new Set(Object.keys(value).map((name) => name.toLowerCase())).size === Object.keys(value).length
    && Object.entries(value).every(([name, headerValue]) => HTTP_TOKEN.test(name)
      // eslint-disable-next-line no-control-regex
      && typeof headerValue === 'string' && !/[\x00-\x08\x0a-\x1f\x7f]/.test(headerValue));
}

export function isProxyAction(value: unknown): value is IProxyAction {
  if (!value || typeof value !== 'object' || !('type' in value)) return false;
  const action = value as Record<string, unknown>;
  switch (action.type) {
    case 'cors':
      return typeof action.allowCredentials === 'boolean'
        && (action.allowOrigin === '*' || action.allowOrigin === 'initiator')
        && isStringArray(action.allowMethods) && action.allowMethods.every((method) => HTTP_TOKEN.test(method))
        && isStringArray(action.allowHeaders) && action.allowHeaders.every((name) => HTTP_TOKEN.test(name));
    case 'setRequestHeaders':
    case 'setResponseHeaders':
      return isHeaderMap(action.headers);
    case 'redirect':
      return typeof action.url === 'string' && isHttpUrl(action.url);
    case 'block':
      return true;
    case 'mockResponse':
      return isFiniteNumber(action.status)
        && Number.isInteger(action.status)
        && action.status >= 100
        && action.status <= 599
        && isHeaderMap(action.headers)
        && typeof action.body === 'string';
    case 'delay':
      return isFiniteNumber(action.milliseconds)
        && action.milliseconds >= 0
        && action.milliseconds <= 30_000;
    case 'networkFailure':
      return typeof action.reason === 'string' && ['Failed', 'Aborted', 'TimedOut', 'AccessDenied',
        'ConnectionClosed', 'ConnectionReset', 'ConnectionRefused', 'ConnectionAborted',
        'ConnectionFailed', 'NameNotResolved', 'InternetDisconnected', 'AddressUnreachable',
        'BlockedByClient', 'BlockedByResponse'].includes(action.reason);
    default:
      return false;
  }
}

export function isProxyRule(value: unknown): value is IProxyRule {
  if (!value || typeof value !== 'object') return false;
  const rule = value as Partial<IProxyRule>;
  return typeof rule.id === 'string'
    && rule.id.length > 0
    && typeof rule.name === 'string'
    && rule.name.length > 0
    && typeof rule.enabled === 'boolean'
    && (rule.source === 'legacy-cors' || rule.source === 'user')
    && (rule.legacyRuleId === undefined || isFiniteNumber(rule.legacyRuleId))
    && (rule.sdkOrigin === undefined || (isHttpOrigin(rule.sdkOrigin)
      && rule.match?.initiatorOrigins?.length === 1 && rule.match.initiatorOrigins[0] === rule.sdkOrigin))
    && !!rule.match
    && typeof rule.match === 'object'
    && (rule.match.caseSensitive === undefined || typeof rule.match.caseSensitive === 'boolean')
    && isStringArray(rule.match.initiatorOrigins)
    && rule.match.initiatorOrigins.length > 0
    && rule.match.initiatorOrigins.every((origin) => origin === '*' || isHttpOrigin(origin))
    && (rule.source !== 'legacy-cors' || (rule.match.initiatorOrigins.length === 1
      && isHttpOrigin(rule.match.initiatorOrigins[0]) && Number.isInteger(rule.legacyRuleId)
      && (rule.legacyRuleId || 0) > 0 && (rule.legacyRuleId || 0) < 1_000_000))
    && typeof rule.match.urlPattern === 'string'
    && rule.match.urlPattern.length > 0
    && (rule.match.methods === undefined || (isStringArray(rule.match.methods)
      && rule.match.methods.every((method) => HTTP_TOKEN.test(method) && method === method.toUpperCase())))
    && (rule.match.resourceTypes === undefined || (isStringArray(rule.match.resourceTypes)
      && rule.match.resourceTypes.every((type) => RESOURCE_TYPES.includes(type as typeof RESOURCE_TYPES[number]))))
    && Array.isArray(rule.actions)
    && rule.actions.length > 0
    && rule.actions.every(isProxyAction)
    && (rule.source !== 'legacy-cors' || (rule.actions.length === 1 && rule.actions[0].type === 'cors'))
    && isFiniteNumber(rule.createdAt)
    && isFiniteNumber(rule.updatedAt);
}

function isSettings(value: unknown): value is IProxySettings {
  if (!value || typeof value !== 'object') return false;
  const settings = value as Partial<IProxySettings>;
  return typeof settings.advancedModeDefault === 'boolean'
    && typeof settings.redactSensitiveHeaders === 'boolean'
    && isFiniteNumber(settings.requestLogLimit)
    && settings.requestLogLimit > 0
    && Number.isInteger(settings.requestLogLimit) && settings.requestLogLimit <= 5000
    && typeof settings.dftEnableCredentials === 'boolean'
    && typeof settings.debugMode === 'boolean'
    && isFiniteNumber(settings.maxRules)
    && settings.maxRules > 0
    && Number.isInteger(settings.maxRules) && settings.maxRules <= 1000
    && isFiniteNumber(settings.autoCleanupDays)
    && Number.isInteger(settings.autoCleanupDays) && settings.autoCleanupDays >= 0 && settings.autoCleanupDays <= 365;
}

export function withLegacyRules(
  state: IProxyAppState,
  legacyRules: IRuleItem[],
): IProxyAppState {
  const existingIds = new Map(state.rules.filter((rule) => rule.source === 'legacy-cors')
    .map((rule) => [rule.legacyRuleId, rule.id]));
  const migratedRules = legacyRules.map((rule) => ({ ...legacyRuleToProxyRule(rule),
    id: existingIds.get(rule.id) ?? `legacy-cors-${rule.id}`,
    ...(state.rules.find(existing => existing.legacyRuleId === rule.id && existing.sdkOrigin === rule.origin)?.sdkOrigin ? { sdkOrigin: rule.origin } : {}) }));
  const userRules = state.rules.filter((rule) => rule.source !== 'legacy-cors');
  const rules = [...userRules, ...migratedRules];
  const ids = new Set(rules.map((rule) => rule.id));
  // Keep existing assignments through SDK updates; do not move or unpause unrelated rules.
  return { ...state, rules, profiles: state.profiles.map((profile) => ({
    ...profile, ruleIds: profile.ruleIds.filter((id) => ids.has(id)),
  })) };
}

export function withLegacyConfig(
  state: IProxyAppState,
  legacyConfig: Record<string, unknown>,
): IProxyAppState {
  return {
    ...state,
    settings: {
      ...state.settings,
      dftEnableCredentials: typeof legacyConfig.dftEnableCredentials === 'boolean'
        ? legacyConfig.dftEnableCredentials
        : state.settings.dftEnableCredentials,
      debugMode: typeof legacyConfig.debugMode === 'boolean'
        ? legacyConfig.debugMode
        : state.settings.debugMode,
      maxRules: typeof legacyConfig.maxRules === 'number'
        ? legacyConfig.maxRules
        : state.settings.maxRules,
      autoCleanupDays: typeof legacyConfig.autoCleanupDays === 'number'
        ? legacyConfig.autoCleanupDays
        : state.settings.autoCleanupDays,
    },
  };
}

export function proxyRuleToLegacyRule(rule: IProxyRule): IRuleItem | null {
  if (rule.source !== 'legacy-cors' || typeof rule.legacyRuleId !== 'number') return null;
  const cors = rule.actions.find((action) => action.type === 'cors');
  const origin = rule.match.initiatorOrigins[0];
  if (!cors || !origin) return null;
  return {
    id: rule.legacyRuleId,
    createdAt: rule.createdAt,
    domain: new URL(origin).hostname,
    origin,
    credentials: cors.allowCredentials,
    extraHeaders: cors.allowHeaders.join(','),
    disabled: !rule.enabled,
    updatedAt: rule.updatedAt,
  };
}

export function getCorsCompatibilityRules(state: IProxyAppState, applyGroups = true): IRuleItem[] {
  return (applyGroups ? effectiveRules(state) : state.rules).flatMap((rule) => {
    const legacyRule = proxyRuleToLegacyRule(rule);
    return legacyRule ? [legacyRule] : [];
  });
}

/** The per-site CORS switch corresponds to one compatibility rule, independent of its author. */
export function siteCorsRule(state: IProxyAppState, origin: string): IProxyRule | null {
  if (!isHttpOrigin(origin)) throw new Error('Invalid SDK CORS scope.');
  const matches = state.rules.filter(rule => rule.source === 'legacy-cors' && rule.match.initiatorOrigins.includes(origin));
  if (matches.length > 1) throw new Error('Multiple CORS rules match this site. Review them in Wireflip.');
  const rule = matches[0];
  if (!rule) return null;
  if (rule.match.initiatorOrigins.length !== 1 || rule.actions.length !== 1 || rule.actions[0].type !== 'cors')
    throw new Error('This rule must be managed in Wireflip.');
  return rule;
}

function nextLegacyRuleId(rules: IProxyRule[]) {
  let id = Math.max(0, ...rules.map(rule => rule.legacyRuleId ?? 0)) + 1;
  const used = new Set(rules.map(rule => rule.id));
  while (used.has(`legacy-cors-${id}`)) id++;
  return id;
}

export type ProxyStateOperation =
  | { kind: 'get' }
  | { kind: 'importScenario'; scenario: ScenarioPackage; bindings: Record<string, string>; expectedState: IProxyAppState }
  | { kind: 'deleteScenario'; id: string; expectedState: IProxyAppState }
  | { kind: 'recover'; state: IProxyAppState }
  | { kind: 'add'; input: Omit<IProxyRule, 'id' | 'createdAt' | 'updatedAt'>; groupId?: string | null }
  | { kind: 'update'; id: string; update: Partial<Omit<IProxyRule, 'id'>>; groupId?: string | null; sdkOrigin?: string; expectedRule?: IProxyRule }
  | { kind: 'createGroup'; name: string }
  | { kind: 'updateGroup'; id: string; name?: string; enabled?: boolean }
  | { kind: 'removeGroup'; id: string; expectedState?: IProxyAppState }
  | { kind: 'remove'; id: string; sdkOrigin?: string; expectedRule?: IProxyRule }
  | { kind: 'replace'; state: IProxyAppState }
  | { kind: 'import'; state: IProxyAppState; merge: boolean; expectedState?: IProxyAppState }
  | { kind: 'siteCors'; origin: string; enabled: boolean; credentials: boolean; expectedRule: IProxyRule | null;
      ownNewRule: boolean; expiresAt?: number }
  | { kind: 'legacyRules'; rules: IRuleItem[] }
  | { kind: 'legacyPatch'; intent: 'add' | 'update' | 'upsert' | 'remove'; rule: Partial<IRuleItem>; sdkOrigin?: string }
  | { kind: 'config'; config: Record<string, unknown> }
  | { kind: 'cleanup' };

function assignGroup(state: IProxyAppState, ruleId: string, groupId: string | null): IProxyAppState {
  if (groupId !== null && !state.profiles.some((profile) => profile.id === groupId)) throw new Error('Group no longer exists. Choose another group.');
  const sourceGroup = state.profiles.find(profile => profile.ruleIds.includes(ruleId));
  // Moving a paused scenario rule out of its safety gate must not activate it.
  if (sourceGroup?.scenario && groupId !== sourceGroup.id) throw new Error(BINDING_ERROR);
  return { ...state, profiles: state.profiles.map((profile) => ({
    ...profile, ruleIds: [...profile.ruleIds.filter((id) => id !== ruleId), ...(profile.id === groupId ? [ruleId] : [])],
  })) };
}

export function mergeProxyState(current: IProxyAppState, incoming: IProxyAppState): IProxyAppState {
  const rules = new Map(current.rules.map((rule) => [rule.id, rule]));
  for (const rule of incoming.rules) rules.set(rule.id, rule);
  const incomingIds = new Set(incoming.rules.map((rule) => rule.id));
  const profiles = new Map(current.profiles.map((profile) => [profile.id, { ...profile,
    ruleIds: profile.ruleIds.filter((id) => !incomingIds.has(id)),
  }]));
  for (const profile of incoming.profiles) {
    const existing = profiles.get(profile.id);
    profiles.set(profile.id, { ...profile, ruleIds: [...new Set([...(existing?.ruleIds || []), ...profile.ruleIds])] });
  }
  return { ...current, rules: [...rules.values()], profiles: [...profiles.values()] };
}

function groupName(name: unknown, current: IProxyAppState, exceptId?: string): string {
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 80) throw new Error('Enter a group name between 1 and 80 characters.');
  const trimmed = name.trim();
  if (current.profiles.some((profile) => profile.id !== exceptId && profile.name.toLowerCase() === trimmed.toLowerCase())) throw new Error('A group with this name already exists.');
  return trimmed;
}

let backgroundWriter = false;
let writeQueue: Promise<unknown> = Promise.resolve();
let onStateSaved: ((state: IProxyAppState) => Promise<void>) | undefined;

/** Only the background installs the writer. Extension pages send operations to it. */
export function initializeProxyStateWriter(onSaved?: (state: IProxyAppState) => Promise<void>) {
  backgroundWriter = true;
  onStateSaved = onSaved;
}

function forwardToBackground(): boolean {
  return !backgroundWriter && typeof location !== 'undefined'
    && ['chrome-extension:', 'moz-extension:'].includes(location.protocol);
}

export async function performProxyStateOperation(operation: ProxyStateOperation): Promise<IProxyAppState> {
  if (forwardToBackground()) {
    const response = await browser.runtime.sendMessage({ type: 'proxyStateOperation', payload: operation });
    if (!isProxyAppState(response?.state)) throw new Error(response?.error || 'Unable to update proxy state.');
    return response.state;
  }
  const run = writeQueue.then(() => applyStateOperation(operation)).catch(error => {
    if (operation.kind === 'importScenario' || operation.kind === 'deleteScenario') throw safeScenarioError(error);
    throw error;
  });
  // A failed operation must not poison later writes.
  writeQueue = run.catch(() => undefined);
  return run;
}

async function applyStateOperation(operation: ProxyStateOperation): Promise<IProxyAppState> {
  if (operation?.kind === 'recover') {
    if (!isProxyAppState(operation.state) || operation.state.rules.length > operation.state.settings.maxRules) {
      throw new Error('Invalid recovery configuration.');
    }
    assertScenarioGroups(operation.state);
    const raw = await browser.storage.local.get(APP_STATE_KEY);
    if (isProxyAppState(raw[APP_STATE_KEY])) throw new Error('Configuration already recovered. Reload before making further changes.');
    await browser.storage.local.set({ preRecoveryBackup: { capturedAt: Date.now(), state: raw[APP_STATE_KEY] } });
    await browser.storage.local.set({ [APP_STATE_KEY]: operation.state });
    try { await onStateSaved?.(operation.state); }
    catch (error) { await browser.storage.local.set(raw); throw error; }
    return operation.state;
  }
  const current = await ensureProxyAppState();
  let next = current;
  if ((operation.kind === 'update' || operation.kind === 'remove') && operation.sdkOrigin !== undefined) {
    const rule = current.rules.find(rule => rule.id === operation.id);
    if (!rule || rule.sdkOrigin !== operation.sdkOrigin || rule.match.initiatorOrigins.length !== 1
      || rule.match.initiatorOrigins[0] !== operation.sdkOrigin) throw new Error('This page cannot change that rule.');
    if (operation.expectedRule && JSON.stringify(rule) !== JSON.stringify(operation.expectedRule)) throw new Error('The rule changed. Request approval again.');
  }
  switch (operation?.kind) {
    case 'get': return current;
    case 'importScenario':
      if (JSON.stringify(current) !== JSON.stringify(operation.expectedState)) throw new Error('Workspace changed. Preview the scenario again.');
      next = importScenarioState(current, operation.scenario, operation.bindings);
      break;
    case 'deleteScenario': {
      if (JSON.stringify(current) !== JSON.stringify(operation.expectedState)) throw new Error('Workspace changed. Preview the scenario again.');
      const group = current.profiles.find(p => p.id === operation.id);
      if (!group) throw new Error('Workspace changed. Preview the scenario again.');
      next = { ...current, profiles: current.profiles.filter(p => p.id !== group.id), rules: current.rules.filter(r => !group.ruleIds.includes(r.id)) };
      break;
    }
    case 'add': {
      const now = Date.now();
      next = { ...current, rules: [...current.rules, { ...operation.input,
        id: crypto.randomUUID(), createdAt: now, updatedAt: now }] };
      if (operation.groupId !== undefined) next = assignGroup(next, next.rules[next.rules.length - 1].id, operation.groupId);
      break;
    }
    case 'update': {
      if (!current.rules.some((rule) => rule.id === operation.id)) throw new Error(`Proxy rule not found: ${operation.id}`);
      next = { ...current, rules: current.rules.map((rule) => {
        if (rule.id !== operation.id) return rule;
        const updated = { ...rule, ...operation.update, id: rule.id, updatedAt: Date.now() };
        // Moving a rule to another origin in the extension revokes its old website ownership.
        if (updated.sdkOrigin && (updated.match.initiatorOrigins.length !== 1 || updated.match.initiatorOrigins[0] !== updated.sdkOrigin))
          updated.sdkOrigin = undefined;
        return updated;
      }) };
      if (operation.groupId !== undefined) next = assignGroup(next, operation.id, operation.groupId);
      break;
    }
    case 'createGroup': {
      if (current.profiles.length >= 100) throw new Error('Maximum limit of 100 groups reached.');
      next = { ...current, profiles: [...current.profiles, { id: crypto.randomUUID(), name: groupName(operation.name, current), enabled: true, ruleIds: [] }] };
      break;
    }
    case 'updateGroup': {
      if (!current.profiles.some((profile) => profile.id === operation.id)) throw new Error('Group no longer exists. Choose another group.');
      next = { ...current, profiles: current.profiles.map((profile) => profile.id === operation.id ? {
        ...profile,
        ...(operation.name !== undefined ? { name: groupName(operation.name, current, profile.id) } : {}),
        ...(operation.enabled !== undefined ? { enabled: operation.enabled } : {}),
      } : profile) };
      break;
    }
    case 'removeGroup': {
      if (!current.profiles.some((profile) => profile.id === operation.id)) throw new Error('Group no longer exists. Choose another group.');
      // Ordinary groups retain switches; scenario deletion must not resume a paused fault.
      const group = current.profiles.find(profile => profile.id === operation.id)!;
      if (group.scenario && JSON.stringify(current) !== JSON.stringify(operation.expectedState)) throw new Error('Workspace changed. Preview the scenario again.');
      next = { ...current, profiles: current.profiles.filter((profile) => profile.id !== operation.id),
        rules: group.scenario ? current.rules.filter(rule => !group.ruleIds.includes(rule.id)) : current.rules };
      break;
    }
    case 'remove':
      next = { ...current, rules: current.rules.filter((rule) => rule.id !== operation.id),
        profiles: current.profiles.map((profile) => ({ ...profile, ruleIds: profile.ruleIds.filter((id) => id !== operation.id) })) };
      break;
    case 'replace': next = operation.state; break;
    case 'import': {
      if (!isProxyAppState(operation.state)) throw new Error('Invalid v2 configuration.');
      if (operation.expectedState && JSON.stringify(operation.expectedState) !== JSON.stringify(current)) {
        throw new Error('Configuration changed. Review the updated preview and try again.');
      }
      next = operation.merge ? mergeProxyState(current, operation.state) : operation.state;
      break;
    }
    case 'siteCors': {
      const existing = siteCorsRule(current, operation.origin);
      if (operation.expiresAt !== undefined && Date.now() >= operation.expiresAt) throw new Error('Approval expired.');
      if (JSON.stringify(existing) !== JSON.stringify(operation.expectedRule)) throw new Error('The rule changed. Request approval again.');
      const now = Date.now();
      if (!existing) {
        if (!operation.enabled) return current;
        const rule = legacyRuleToProxyRule({ id: nextLegacyRuleId(current.rules), origin: operation.origin,
          domain: new URL(operation.origin).hostname, disabled: false, credentials: operation.credentials, createdAt: now, updatedAt: now });
        if (operation.ownNewRule) rule.sdkOrigin = operation.origin;
        next = { ...current, rules: [...current.rules, rule] };
      } else {
        const action = existing.actions[0];
        if (action.type !== 'cors') throw new Error('This rule must be managed in Wireflip.');
        const changeCredentials = operation.enabled && operation.credentials !== action.allowCredentials;
        if (!changeCredentials && existing.enabled === operation.enabled) return current;
        const actions: IProxyAction[] = changeCredentials ? [{ ...action, allowCredentials: operation.credentials,
          allowOrigin: operation.credentials ? 'initiator' : action.allowOrigin }] : existing.actions;
        const updated = { ...existing, enabled: operation.enabled, actions, updatedAt: now };
        next = { ...current, rules: current.rules.map(rule => rule.id === existing.id ? updated : rule) };
      }
      break;
    }
    case 'legacyRules': next = withLegacyRules(current, operation.rules); break;
    case 'legacyPatch': {
      const rules = getCorsCompatibilityRules(current, false);
      const patch = operation.rule;
      const existing = rules.find((rule) => operation.intent === 'upsert'
        ? rule.origin === patch.origin : rule.id === patch.id);
      if (operation.sdkOrigin !== undefined) {
        if (!isHttpOrigin(operation.sdkOrigin) || operation.intent !== 'upsert' || patch.origin !== operation.sdkOrigin)
          throw new Error('Invalid SDK CORS scope.');
        const owned = current.rules.find(rule => rule.legacyRuleId === existing?.id && rule.source === 'legacy-cors');
        if (owned && owned.sdkOrigin !== operation.sdkOrigin) throw new Error('This CORS rule is managed in Wireflip. Change it in the extension.');
      }
      if (operation.intent === 'remove') {
        next = withLegacyRules(current, rules.filter((rule) => rule.id !== patch.id));
        break;
      }
      if (operation.intent === 'update' && !existing) throw new Error(`Rule not found: ${patch.id}`);
      if (operation.intent === 'add' && rules.some((rule) => rule.origin === patch.origin)) {
        throw new Error(`Rule for origin "${patch.origin}" already exists`);
      }
      if (!existing && (!patch.origin || !isHttpOrigin(patch.origin))) throw new Error('A valid HTTP(S) page origin is required.');
      const now = Date.now();
      const rule = existing ? { ...existing, ...patch, id: existing.id, updatedAt: now }
        : { credentials: current.settings.dftEnableCredentials, disabled: false, ...patch,
          id: nextLegacyRuleId(current.rules), createdAt: patch.createdAt ?? now,
          updatedAt: now, domain: new URL(patch.origin!).hostname } as IRuleItem;
      next = withLegacyRules(current, existing ? rules.map((item) => item.id === existing.id ? rule : item) : [...rules, rule]);
      if (operation.sdkOrigin) next = { ...next, rules: next.rules.map(value => value.source === 'legacy-cors' && value.legacyRuleId === rule.id
        ? { ...value, sdkOrigin: operation.sdkOrigin } : value) };
      break;
    }
    case 'config': next = withLegacyConfig(current, operation.config); break;
    case 'cleanup': {
      if (!current.settings.autoCleanupDays) return current;
      const cutoff = Date.now() - current.settings.autoCleanupDays * 86400000;
      const rules = getCorsCompatibilityRules(current, false).filter((rule) => !rule.disabled || rule.updatedAt >= cutoff);
      next = withLegacyRules(current, rules);
      break;
    }
    default: throw new Error('Unsupported proxy state operation.');
  }
  next = { ...next, profiles: next.profiles.map(profile => profile.scenario ? { ...profile,
    scenario: { ...profile.scenario, ruleRefs: Object.fromEntries(Object.entries(profile.scenario.ruleRefs).filter(([, id]) => profile.ruleIds.includes(id))) },
  } : profile) };
  if (!isProxyAppState(next)) throw new Error('Invalid rule or configuration. Use HTTP(S) page origins, valid headers and supported actions.');
  assertScenarioGroups(next);
  if (next.rules.length > next.settings.maxRules && next.rules.length > current.rules.length) {
    throw new Error(`Maximum limit of ${next.settings.maxRules} rules reached`);
  }
  if (operation.kind === 'import') {
    await browser.storage.local.set({ preImportBackup: { version: '2.0', state: current, timestamp: Date.now() } });
  }
  await browser.storage.local.set({ [APP_STATE_KEY]: next });
  try {
    await onStateSaved?.(next);
  } catch (error) {
    // Keep storage and browser rules at the previous configuration if application fails.
    await browser.storage.local.set({ [APP_STATE_KEY]: current });
    await onStateSaved?.(current).catch(() => undefined);
    throw error;
  }
  return next;
}

export async function saveProxyAppState(state: IProxyAppState): Promise<void> {
  await performProxyStateOperation({ kind: 'replace', state });
}

export async function addProxyRule(input: Omit<IProxyRule, 'id' | 'createdAt' | 'updatedAt'>, groupId?: string | null): Promise<IProxyRule> {
  const state = await performProxyStateOperation({ kind: 'add', input, groupId });
  return state.rules[state.rules.length - 1];
}

export async function updateProxyRule(id: string, update: Partial<Omit<IProxyRule, 'id'>>, groupId?: string | null): Promise<IProxyRule> {
  const state = await performProxyStateOperation({ kind: 'update', id, update, groupId });
  return state.rules.find((rule) => rule.id === id)!;
}

export async function removeProxyRule(id: string): Promise<void> {
  await performProxyStateOperation({ kind: 'remove', id });
}

let migrationInFlight: Promise<IProxyAppState> | undefined;

async function ensureProxyAppStateInternal(): Promise<IProxyAppState> {
  const stored = await browser.storage.local.get([
    APP_STATE_KEY,
    LEGACY_BACKUP_KEY,
    LEGACY_RULES_KEY,
    LEGACY_CONFIG_KEY,
    'invalidProxyStateBackup',
  ]);

  if (isProxyAppState(stored[APP_STATE_KEY])) {
    return stored[APP_STATE_KEY];
  }

  if (stored[APP_STATE_KEY] !== undefined) {
    if (!stored.invalidProxyStateBackup) {
      await browser.storage.local.set({ invalidProxyStateBackup: { capturedAt: Date.now(), state: stored[APP_STATE_KEY] } });
    }
    throw new Error('CORRUPTION: Proxy state is invalid or uses an unsupported schema. Original data was preserved. Restore a valid backup to recover.');
  }

  const legacyRules = Array.isArray(stored[LEGACY_RULES_KEY])
    ? stored[LEGACY_RULES_KEY] as IRuleItem[]
    : [];
  const legacyConfig = stored[LEGACY_CONFIG_KEY]
    && typeof stored[LEGACY_CONFIG_KEY] === 'object'
    ? stored[LEGACY_CONFIG_KEY] as Record<string, unknown>
    : {};
  const now = Date.now();
  const state = migrateLegacyState(legacyRules, legacyConfig, now);
  const values: Record<string, unknown> = { [APP_STATE_KEY]: state };

  if (!stored[LEGACY_BACKUP_KEY]) {
    values[LEGACY_BACKUP_KEY] = {
      schemaVersion: 1,
      capturedAt: now,
      allowedOrigins: stored[LEGACY_RULES_KEY] ?? [],
      extConfig: stored[LEGACY_CONFIG_KEY] ?? {},
    } satisfies ILegacyBackup;
  }

  if (!isProxyAppState(state)) throw new Error('Invalid legacy data. Original data was preserved.');
  await browser.storage.local.set(values);
  const verification = await browser.storage.local.get(APP_STATE_KEY);
  if (!isProxyAppState(verification[APP_STATE_KEY])) {
    throw new Error('Proxy state migration could not be verified. Legacy data was left untouched.');
  }
  return verification[APP_STATE_KEY];
}

export async function ensureProxyAppState(): Promise<IProxyAppState> {
  if (forwardToBackground()) return performProxyStateOperation({ kind: 'get' });
  if (migrationInFlight) return migrationInFlight;
  const operation = ensureProxyAppStateInternal();
  migrationInFlight = operation;
  try {
    return await operation;
  } finally {
    if (migrationInFlight === operation) migrationInFlight = undefined;
  }
}
