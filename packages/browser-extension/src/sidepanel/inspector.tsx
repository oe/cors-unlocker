import { TabStatus } from '@/components/tab-status';
import { summarizeTabRules } from '@/common/tab-rule-summary';
import { isRecordingRequests } from '@/background/toolbar-state';
import { hasActiveQuickControls, needsProxy } from '@/common/quick-controls';
import { t, translateError, useLocale } from '@/common/i18n';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import browser from 'webextension-polyfill';
import { CircleHelp, CircleSlash2, Eraser, ExternalLink, Plus, RotateCw, Search, X } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { TourOverlay } from './tour-overlay';
import { BrandMark } from '@/components/brand-mark';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { RuleDialog, draftFromRule, EMPTY_DRAFT, ACTION_TEMPLATES, type RuleDraft } from '@/components/rule-dialog';
import { APP_STATE_KEY, isRuleEnabled, ruleGroup, type IProxyProfile, type IProxyRule } from '@/common/proxy-state';
import { explainRuleMatch, ruleAppliesToOrigin } from '@/common/rule-explanation';
import { RuleGroupControls } from '@/components/rule-group-controls';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { IAdvancedProxyStatus, IRequestLogEntry } from '@/background/advanced-proxy';
import { parseInspectorTabId } from '@/common/inspector-target';
import { isSupportedProtocol } from '@/common/utils';

function statusVariant(entry: IRequestLogEntry): 'default' | 'secondary' | 'destructive' | 'outline' {
  if (entry.outcome === 'blocked' || entry.outcome === 'failed') return 'destructive';
  if (entry.outcome === 'mocked') return 'secondary';
  return entry.status && entry.status >= 400 ? 'destructive' : 'outline';
}

function verificationMessage(rule: IProxyRule, connected: boolean, entry: IRequestLogEntry | null | undefined, hasNewRequests: boolean): string {
  if (!rule.enabled) return 'Rule disabled. Requests use their original behavior unless other rules apply.';
  if (needsProxy(rule) && !connected) return 'Preparing enabled rules';
  if (!entry) return hasNewRequests
    ? 'Requests recorded, but none matched this rule. Repeat the target request or edit its conditions.'
    : 'Saved. Trigger the request again on the page to verify it.';
  if (entry.outcome === 'pending') return 'Request in progress. Waiting for the result.';
  if (entry.diagnostics.length) return 'Request matched with warnings. Review the result.';
  return entry.changes?.length
    ? 'Request matched. Recorded changes are ready to review.'
    : 'Request matched, but no changes were recorded. Check the request details.';
}

enum TourMatch { SeenBefore = 1, NewRequest, ClickedLink, PageLoad }
interface TourAction { at: number; path: string; reload?: boolean }
interface TourState { action?: TourAction; editing?: boolean; ruleId?: string; verifyByReload?: boolean; verified?: boolean }

function inActionWindow(entry: IRequestLogEntry, action?: TourAction) {
  return !!action && entry.startedAt >= action.at && entry.startedAt <= action.at + 5_000;
}

export function Inspector() {
  useLocale();
  const requestedTabId = useMemo(() => {
    return parseInspectorTabId(location.search);
  }, []);
  const [tabId, setTabId] = useState<number | null>(null);
  const [origin, setOrigin] = useState('');
  const [status, setStatus] = useState<IAdvancedProxyStatus | null>(null);
  const [entries, setEntries] = useState<IRequestLogEntry[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [rules, setRules] = useState<IProxyRule[]>([]);
  const [profiles, setProfiles] = useState<IProxyProfile[]>([]);
  const [draft, setDraft] = useState<RuleDraft | null>(null);
  const [verification, setVerification] = useState<{ ruleId: string; since: number; guided?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [tour, setTour] = useState<TourState | null>(null);
  const tourTrigger = useRef<HTMLButtonElement>(null);
  const [view, setView] = useState('requests');
  const siteRules = useMemo(() => rules.filter(rule => ruleAppliesToOrigin(rule, origin)), [rules, origin]);
  const summary = useMemo(() => summarizeTabRules({ rules, profiles }, origin), [rules, profiles, origin]);
  const recording = !!status && (!status.origin || status.origin === origin) && isRecordingRequests(status);
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [targetError, setTargetError] = useState<string | null>(null);
  const syncVersion = useRef(0);
  const target = useRef('');
  const requestDetail = useRef<HTMLDivElement>(null);

  const sync = useCallback(async () => {
    const version = ++syncVersion.current;
    const tab = requestedTabId === null
      ? (await browser.tabs.query({ active: true, lastFocusedWindow: true }))[0]
      : await browser.tabs.get(requestedTabId).catch(() => undefined);
    if (version !== syncVersion.current) return;
    if (typeof tab?.id !== 'number' || !tab.url) {
      setTabId(null); setTour(null); setRules([]); setSelectedId(null); setDraft(null); setVerification(null);
      setOrigin('');
      setStatus(null);
      setEntries([]);
      setTargetError('Select a regular HTTP or HTTPS tab, then reopen the inspector.');
      return;
    }
    let url: URL;
    try {
      url = new URL(tab.url);
    } catch {
      setTabId(null); setTour(null); setRules([]); setSelectedId(null); setDraft(null); setVerification(null);
      setOrigin('');
      setStatus(null);
      setEntries([]);
      setTargetError('The selected tab has an invalid URL. Select an HTTP or HTTPS tab.');
      return;
    }
    if (!isSupportedProtocol(url.protocol)) {
      setTabId(null); setTour(null); setRules([]); setSelectedId(null); setDraft(null); setVerification(null);
      setOrigin('');
      setStatus(null);
      setEntries([]);
      setTargetError(`${url.protocol} pages cannot be inspected. Select an HTTP or HTTPS tab.`);
      return;
    }
    if (target.current !== `${tab.id}:${url.origin}`) { setStatus(null); setTour(null); setSelectedId(null); setDraft(null); setEntries([]); setRules([]); setMessage(null); setVerification(null); }
    target.current = `${tab.id}:${url.origin}`;
    setTabId(tab.id);
    setOrigin(url.origin);
    setTargetError(null);
    const [nextStatus, nextEntries, state] = await Promise.all([
      browser.runtime.sendMessage({ type: 'getAdvancedProxyStatus', payload: { tabId: tab.id } }),
      browser.runtime.sendMessage({ type: 'getAdvancedProxyLog', payload: { tabId: tab.id } }),
      browser.runtime.sendMessage({ type: 'getProxyState' }),
    ]);
    if (version !== syncVersion.current) return;
    setRules(state.rules || []);
    setProfiles(state.profiles || []);
    setStatus(nextStatus);
    setEntries(nextEntries || []);
  }, [requestedTabId]);

  const tourReady = tabId !== null && !!status && status.phase !== 'connecting' && status.phase !== 'error';
  useEffect(() => {
    if (tourReady && !localStorage.getItem('inspectorTourShown')) {
      localStorage.setItem('inspectorTourShown', '1');
      setTour({});
    }
  }, [tourReady]);

  const logRefresh = useRef({ running: false, again: false });
  const refreshLogs = useCallback(async () => {
    if (logRefresh.current.running) { logRefresh.current.again = true; return; }
    logRefresh.current.running = true;
    try {
      do {
        logRefresh.current.again = false;
        const version = syncVersion.current;
        const currentTarget = target.current;
        const id = Number(currentTarget.split(':')[0]);
        if (!currentTarget) return;
        const next = await browser.runtime.sendMessage({ type: 'getAdvancedProxyLog', payload: { tabId: id } });
        if (version === syncVersion.current && currentTarget === target.current) setEntries(next || []);
      } while (logRefresh.current.again);
    } catch (error) { setMessage(String(error)); }
    finally { logRefresh.current.running = false; }
  }, []);

  useEffect(() => {
    void sync().catch((error) => setMessage(String(error)));
    const listener = (message: any) => {
      if (message?.payload?.tabId !== tabId) return;
      if (message.type === 'advancedProxyLogChange') void refreshLogs();
      if (message.type === 'advancedProxyStatusChange') void sync();
    };
    const onTabUpdated = (updatedTabId: number, changeInfo: browser.Tabs.OnUpdatedChangeInfoType) => {
      if (!changeInfo.url) return;
      if (requestedTabId === updatedTabId || (requestedTabId === null && tabId === updatedTabId)) {
        void sync();
      }
    };
    const onStorage = (changes: Record<string, browser.Storage.StorageChange>, area: string) => {
      if (area === 'local' && changes[APP_STATE_KEY]) void sync();
    };
    browser.storage.onChanged.addListener(onStorage);
    browser.runtime.onMessage.addListener(listener);
    browser.tabs.onUpdated.addListener(onTabUpdated);
    if (requestedTabId === null) browser.tabs.onActivated.addListener(sync);
    return () => {
      browser.storage.onChanged.removeListener(onStorage);
      browser.runtime.onMessage.removeListener(listener);
      browser.tabs.onUpdated.removeListener(onTabUpdated);
      if (requestedTabId === null) browser.tabs.onActivated.removeListener(sync);
    };
  }, [requestedTabId, sync, tabId, refreshLogs]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return query
      ? entries.filter((entry) => `${entry.method} ${entry.url} ${entry.status || ''}`.toLowerCase().includes(query))
      : entries;
  }, [entries, search]);
  const enabledCount = summary.enabledRules ?? 0;
  const selected = filtered.find((entry) => entry.id === selectedId);
  const savedRule = rules.find((rule) => rule.id === verification?.ruleId);
  const tourRule = verification && tour?.ruleId === verification.ruleId ? verification : null;
  const afterVerification = (entry: IRequestLogEntry) => verification && entry.startedAt >= verification.since
    && (!tourRule || inActionWindow(entry, tour?.action));
  const verifiedRequest = verification && entries.find(entry => afterVerification(entry) && entry.matchedRuleIds.includes(verification.ruleId));
  const hasNewRequests = !!verification && entries.some(afterVerification);
  const candidates = useMemo(() => {
    const result = new Map<string, TourMatch>();
    const action = tour?.action;
    if (!action || tour?.ruleId) return result;
    if (action.reload) {
      const requests = entries.filter(entry => inActionWindow(entry, action));
      if (requests.some(entry => entry.resourceType === 'Document' && new URL(entry.url).origin === origin)) {
        for (const entry of requests) {
          const page = entry.resourceType === 'Document' && new URL(entry.url).origin === origin;
          result.set(entry.id, page ? TourMatch.PageLoad : TourMatch.NewRequest);
        }
      }
      return result;
    }
    const api = entries.filter(entry => ['Fetch', 'XHR'].includes(entry.resourceType));
    const key = (entry: IRequestLogEntry) => entry.method + ' ' + entry.url.split('?')[0];
    const previous = new Set(api.filter(entry => entry.startedAt < action.at).map(key));
    for (const entry of api) {
      if (!inActionWindow(entry, action)) continue;
      const url = new URL(entry.url);
      const linked = action.path.length > 1 && url.origin === origin && url.pathname.endsWith(action.path);
      result.set(entry.id, linked ? TourMatch.ClickedLink : previous.has(key(entry)) ? TourMatch.SeenBefore : TourMatch.NewRequest);
    }
    return result;
  }, [entries, tour?.action, tour?.ruleId, origin]);
  const delayApplied = tourRule && entries.some(entry => inActionWindow(entry, tour?.action)
    && entry.matchedRuleIds.includes(tourRule.ruleId) && entry.changes?.some(change => change.label === 'Delay'));
  useEffect(() => {
    if (delayApplied) setTour(current => current && !current.verified ? { ...current, verified: true } : current);
  }, [delayApplied]);
  const step = !tour ? 0 : tour.verified ? (view === 'rules' ? 8 : 7) : !recording ? 1 : tourRule ? 6
    : draft && tour.editing ? 5 : selected && candidates.has(selected.id) ? 4 : candidates.size ? 3 : 2;
  // Pin the suggested request above the complete recording, including background traffic.
  const suggested = step === 3 ? filtered.reduce<IRequestLogEntry | undefined>((best, entry) => {
    const rank = candidates.get(entry.id);
    if (!rank) return best;
    if (!best) return entry;
    const previous = candidates.get(best.id)!;
    return rank > previous || (rank === previous && entry.startedAt < best.startedAt) ? entry : best;
  }, undefined) : undefined;
  const visibleEntries = suggested ? [suggested, ...filtered.filter(entry => entry !== suggested)] : filtered;
  useEffect(() => {
    if ((step !== 2 && step !== 6) || tabId === null) return;
    let port: browser.Runtime.Port;
    const connect = () => {
      port?.disconnect();
      port = browser.tabs.connect(tabId, { name: 'wireflip:tour-action', frameId: 0 });
      port.onMessage.addListener((action: TourAction) => {
        if (typeof action?.at === 'number' && typeof action.path === 'string') {
          setTour(current => current && { ...current, action });
        }
      });
      port.onDisconnect.addListener(() => { void browser.runtime.lastError; });
    };
    const onUpdated = (id: number, change: browser.Tabs.OnUpdatedChangeInfoType) => {
      if (id === tabId && change.status === 'complete') connect();
    };
    connect();
    browser.tabs.onUpdated.addListener(onUpdated);
    return () => { browser.tabs.onUpdated.removeListener(onUpdated); port.disconnect(); };
  }, [step, tabId]);
  const closeTour = () => {
    setTour(null);
    if (!draft) requestAnimationFrame(() => tourTrigger.current?.focus());
  };
  useEffect(() => {
    if (!step) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setTour(null); if (!draft) requestAnimationFrame(() => tourTrigger.current?.focus()); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [step, draft]);
  useEffect(() => {
    if (step === 4 || step === 5) document.querySelector('[data-tour-target="true"]')?.scrollIntoView?.({ block: 'nearest' });
  }, [step]);

  const instructions = [
    '', 'Click Start recording requests to capture traffic from this tab.',
    tour?.action?.reload ? 'Waiting for the page request…' : 'Click Reload this page to record a request.',
    visibleEntries[0]?.resourceType?.toLowerCase() === 'document'
      ? 'Click the page request to practise. To find a search API later, search on the page and look for a new Fetch or XHR request.'
      : 'Click the first request to see its available actions.',
    'Choose Delay for this request.',
    'Set a delay in milliseconds, then save the rule.',
    tour?.verifyByReload ? 'Reload the page to test the delay.' : 'Repeat the same action on the page to test the delay.',
    'Delay applied. Open Rules to find the delay rule.',
    'Turn off the highlighted rule to restore normal speed.',
  ];
  const highlighted = step === 3 ? visibleEntries[0]?.id : undefined;
  const coach = step > 0 && <TourOverlay step={step} targetId={highlighted}>
    <p aria-live="polite" className="min-w-0 flex-1"><strong>{step}/8</strong> · {t(instructions[step])}{step === 1 && __TARGET__ === 'chrome' && ' ' + t('Chrome shows a debugging banner while Wireflip records this tab.')}</p>
    <Button size="icon-xs" variant="ghost" aria-label={t('End tour')} title={t('End tour')} onClick={closeTour}><X /></Button>
  </TourOverlay>;
  const showRequest = (id: string) => {
    setView('requests'); setSearch(''); setSelectedId(id);
    requestAnimationFrame(() => requestDetail.current?.scrollIntoView?.({ block: 'start' }));
  };

  const toggle = async (enabled: boolean) => {
    if (tabId === null) return;
    setBusy(true);
    try {
    const next = await browser.runtime.sendMessage({
      type: enabled ? 'enableAdvancedProxy' : 'disableAdvancedProxy',
      payload: { tabId },
    });
    setStatus(next);
    } catch (error) { setMessage(String(error)); }
    finally { setBusy(false); }
  };

  const retryRules = async () => {
    if (tabId === null) return;
    setBusy(true); setMessage(null);
    try {
      const next = await browser.runtime.sendMessage({ type: 'retryRuleExecution', payload: { tabId } });
      setStatus(next);
      if (next?.error) setMessage(next.error);
    } catch (error) { setMessage(String(error)); }
    finally { setBusy(false); }
  };

  const reloadPage = async () => {
    if (tabId === null || !recording) return;
    setBusy(true);
    try {
      if (step === 2 || step === 6) setTour(current => current && { ...current, action: { at: Date.now(), path: '', reload: true } });
      await browser.tabs.reload(tabId);
    }
    catch (error) { setMessage(String(error)); }
    finally { setBusy(false); }
  };

  const clear = async () => {
    if (tabId === null) return;
    await browser.runtime.sendMessage({ type: 'clearAdvancedProxyLog', payload: { tabId } });
    setEntries([]);
    setSearch('');
    setSelectedId(null);
  };

  const createRule = (entry: IRequestLogEntry, template = 'responseHeaders') => {
    if (tour) {
      if (step === 4 && template === 'delay') setTour({ ...tour, editing: true });
      else setTour(null);
    }
    const resourceTypes = __TARGET__ === 'chrome' && entry.resourceType === 'Fetch' ? ['Fetch', 'XHR'] : [entry.resourceType];
    if (template === 'delay') {
      const existing = siteRules.find(rule => rule.source === 'user' && !rule.sdkOrigin && !ruleGroup(rule.id, profiles)
        && rule.actions.length === 1 && rule.actions[0].type === 'delay'
        && rule.match.initiatorOrigins.length === 1 && rule.match.initiatorOrigins[0] === origin
        && rule.match.urlPattern === entry.url && rule.match.methods?.length === 1 && rule.match.methods[0] === entry.method
        && (rule.match.resourceTypes?.length === 1 && rule.match.resourceTypes[0] === entry.resourceType
          || __TARGET__ === 'chrome' && ['Fetch', 'XHR'].includes(entry.resourceType) && rule.match.resourceTypes?.length === 2
            && ['Fetch', 'XHR'].every(type => rule.match.resourceTypes?.includes(type))));
      if (existing) {
        setDraft({ ...draftFromRule(existing, profiles), enabled: true, capturedRequest: entry.url });
        return;
      }
    }
    setDraft({ ...EMPTY_DRAFT, capturedRequest: entry.url, name: `${t(template === 'mock' ? 'Mock response' : template === 'delay' ? 'Delay' : template === 'failure' ? 'Network failure' : template === 'block' ? 'Block request' : 'Set response headers')} · ${new URL(entry.url).pathname}`,
      origins: origin, urlPattern: entry.url, methods: [entry.method.toUpperCase()],
      // Chrome can report the same fetch as XHR once interception starts.
      resourceTypes, actions: JSON.stringify(ACTION_TEMPLATES[template], null, 2) });
  };
  const toggleRule = async (rule: IProxyRule, enabled: boolean) => {
    setBusy(true);
    try {
      const result = await browser.runtime.sendMessage({ type: 'saveProxyRule', payload: { rule: { id: rule.id, enabled } } });
      if (!result?.success) throw new Error(result?.error || 'Unable to update rule.');
      await sync();
      if (!enabled && tour?.ruleId === rule.id) { setVerification(null); closeTour(); }
    } catch (error) { setMessage(String(error)); } finally { setBusy(false); }
  };

  return (
    <main className="flex h-dvh min-h-64 flex-col gap-1 bg-background px-1.5 py-1 text-foreground">
      <header className="sticky top-0 z-10 flex items-center justify-between gap-1.5 bg-background">
        <div className="flex min-w-0 items-center gap-2">
          <BrandMark />
          <div className="min-w-0">
            <h1 className="text-sm font-semibold">{t("Request panel")}</h1>
            <p className="truncate text-xs text-muted-foreground">{origin || t("No supported tab")}</p>
          </div>
        </div>
        <Button title={__TARGET__ === 'chrome' && !recording ? t('Chrome shows a debugging banner while Wireflip records this tab.') : undefined} data-tour-target={step === 1} size="sm" variant={recording ? 'outline' : 'default'}
          disabled={busy || tabId === null || status?.phase === 'connecting'}
          onClick={() => void toggle(!recording)}
        >{t(status?.phase === 'connecting' ? 'Connecting…' : recording ? 'Stop recording requests' : 'Start recording requests')}</Button>
      </header>

      {status && origin && <TabStatus origin={origin} status={status} summary={summary}>
        <Button ref={tourTrigger} size="xs" variant="ghost" className="ml-auto" disabled={tabId === null} aria-pressed={!!tour} onClick={() => {
          if (tour) { closeTour(); return; }
          setView('requests'); setSearch(''); setSelectedId(null);
          setVerification(null); setTour({});
        }}><CircleHelp />{t('Quick tour')}</Button>
      </TabStatus>}
      {step !== 5 && coach}
      {step === 1 && __TARGET__ === 'firefox' && <details className="text-xs text-muted-foreground">
        <summary className="cursor-pointer">{t('About request capture')}</summary>
        <p>{t('Start recording to inspect this tab’s traffic. Saved rules work without recording.')}</p>
        <p>{t('Firefox CORS: response headers only.')}</p>
      </details>}
      {recording && status?.quickControls && hasActiveQuickControls(status.quickControls) && <p className="text-xs text-muted-foreground">{t('Stopping recording clears temporary changes. Saved rules keep running.')}</p>}

      {targetError || status?.phase === 'error' ? (
        <Alert>
          <CircleSlash2 />
          <AlertTitle>{targetError ? t("This page is unavailable") : t("Rule execution needs attention")}</AlertTitle>
          <AlertDescription>
            {targetError || status?.error ? translateError(targetError || status?.error || '') : t("Enabled rules run automatically on matching pages.")}
          </AlertDescription>
          {!targetError && siteRules.some(rule => isRuleEnabled(rule, profiles) && needsProxy(rule)) ? <Button size="sm" variant="outline" disabled={busy} onClick={() => void retryRules()}>{t('Retry rules')}</Button> : null}
        </Alert>
      ) : null}
      {message ? <Alert><AlertDescription>{translateError(message)}</AlertDescription></Alert> : null}

      <Tabs className="min-h-40 flex-1 gap-1.5" value={view} onValueChange={value => { setView(value); if (value !== 'requests' && step !== 7) setTour(null); }}>
      <TabsList variant="line" className="w-full shrink-0"><TabsTrigger value="requests">{t('Requests')} ({entries.length})</TabsTrigger><TabsTrigger value="rules" data-tour-target={step === 7}>{t('Rules')} ({siteRules.length})</TabsTrigger></TabsList>
      <TabsContent value="requests" className="flex min-h-0 flex-col gap-1.5 overflow-y-auto">
      {savedRule && !verification?.guided && !tour && view === 'requests' ? <Alert role="status"><AlertTitle>{savedRule.name}</AlertTitle><AlertDescription className="text-wrap [&_p:not(:last-child)]:mb-2">
        <p>{t(ruleGroup(savedRule.id, profiles)?.enabled === false ? 'Group paused. This rule will not apply until the group is enabled.' : verificationMessage(savedRule, status?.phase === 'connected', verifiedRequest, hasNewRequests))}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {verifiedRequest ? <Button size="sm" variant="outline" onClick={() => showRequest(verifiedRequest.id)}>{t('View request')}</Button> : null}
          {savedRule.enabled ? <Button size="sm" variant="outline" disabled={busy} onClick={() => void toggleRule(savedRule, false)}>{t('Disable this rule')}</Button> : null}
          {savedRule.enabled && hasNewRequests && !verifiedRequest?.changes?.length ? <Button size="sm" variant="outline" disabled={busy} onClick={() => setDraft(draftFromRule(savedRule, profiles))}>{t('Edit proxy rule')}</Button> : null}
          <Button size="sm" variant="ghost" onClick={() => { setVerification(null); if (tourRule) setTour(null); }}>{t('Dismiss')}</Button>
        </div>
      </AlertDescription></Alert> : null}
      {(recording || entries.length > 0 || search) && <div className="flex flex-wrap items-center gap-1">
        {recording && tabId !== null && <Button size="icon-sm" variant="ghost" data-tour-target={step === 2 || step === 6} aria-label={t('Reload this page')} title={t('Reload this page')} disabled={busy} onClick={() => void reloadPage()}><RotateCw /></Button>}
        {(entries.length > 0 || search) && <>
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input aria-label={t("Filter URL, method, status")} className="h-7 pl-7" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("Filter URL, method, status")} />
          </div>
          <Button size="icon-sm" variant="ghost" disabled={!entries.length || busy} onClick={() => void clear().catch((error) => setMessage(String(error)))} aria-label={t("Clear requests")} title={t("Clear requests")}><Eraser /></Button>
        </>}
      </div>}
      {!tour && !selected && filtered.length > 0 && <p className="text-xs text-muted-foreground">{t("Select a request to mock its response or change its behavior.")}</p>}

      <ScrollArea className="min-h-10 shrink rounded-lg border overflow-hidden" aria-label={t('Recent activity')}>
        {visibleEntries.length > 0 ? (
          <div key="activity-rows" className="flex flex-col">
            {visibleEntries.map((entry) => {
              const address = /^https?:\/\/([^/]+)(.*)$/i.exec(entry.url);
              const path = address ? address[2] || '/' : entry.url;
              return (
              <button key={entry.id} data-tour-target={step === 3 && highlighted === entry.id} aria-label={`${entry.method} ${entry.url} · ${entry.status || t(entry.outcome)}`} aria-pressed={selectedId === entry.id} className="flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-left hover:bg-muted aria-pressed:bg-muted focus-visible:outline-2 focus-visible:outline-ring" onClick={() => setSelectedId(entry.id)}>
                <Badge variant="secondary">{entry.method}</Badge>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium" title={entry.url}>{step === 3 ? path.replace(/[a-f0-9]{24,}/gi, value => value.slice(0, 6) + '…' + value.slice(-4)) : path}</p>
                  {step === 3 && highlighted === entry.id && !tour?.action?.reload && candidates.get(entry.id) !== TourMatch.NewRequest && <p className="text-xs font-medium">{t(candidates.get(entry.id) === TourMatch.ClickedLink ? 'Matches the link you clicked' : 'Also seen before your action')}</p>}
                  <p className="truncate text-xs text-muted-foreground">{address && address[1] + ' · '}{entry.resourceType} · {entry.duration ?? 0} ms{entry.changes?.length ? ` · ${t('Modified')}` : ''}</p>
                </div>
                <Badge variant={statusVariant(entry)}>{entry.status || t(entry.outcome)}</Badge>
              </button>
              );
            })}
          </div>
        ) : (
          <div key="activity-empty" role="status" className="flex flex-col items-start gap-1 p-2 text-left text-sm text-muted-foreground">
            <p>{t(entries.length > 0 ? 'No requests match this filter.' : 'No activity recorded yet.')}</p>
            {entries.length > 0 ? (
              <Button size="sm" variant="ghost" onClick={() => setSearch('')}>{t('Clear filter')}</Button>
            ) : tabId !== null && (
              <p className="text-xs leading-4">{t(recording
                ? 'Go back to the page and try an action, such as searching. Or reload the page. New requests will appear here.'
                : 'Click “Start recording requests”, then reload the page or try an action such as searching.')}</p>
            )}
          </div>
        )}
      </ScrollArea>


      {selected ? (
        <div ref={requestDetail} className="max-h-[60%] shrink-0 overflow-y-auto">
        <Card size="sm" className="data-[size=sm]:[--card-spacing:--spacing(1.5)]">
          <CardHeader>
            <CardTitle className="break-all text-xs">{selected.method} {selected.url}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-1.5">
            <div className="flex flex-wrap gap-1">
              <Button size="sm" onClick={() => createRule(selected, 'mock')}>{__TARGET__ === 'firefox' ? t("Replace body") : t("Mock")}</Button>
              <Button data-tour-target={step === 4} size="sm" variant="outline" onClick={() => createRule(selected, 'delay')}>{t("Delay")}</Button>
              <Button size="sm" variant="outline" onClick={() => createRule(selected, 'failure')}>{t("Network failure")}</Button>
              <Button size="sm" variant="outline" onClick={() => createRule(selected, 'block')}>{t("Block")}</Button>
              <Button size="sm" variant="outline" onClick={() => createRule(selected)}>{t("Headers")}</Button>
            </div>
            <div className="flex flex-wrap gap-1">
              <Badge variant="outline">{selected.resourceType}</Badge>
              <Badge variant="outline">{t(selected.outcome)}</Badge>
              {(selected.matchedRules || selected.matchedRuleIds.map((id) => ({ id, name: id }))).map((rule) => <Badge key={rule.id} variant="secondary">{rule.name}</Badge>)}
            </div>
            {selected.diagnostics.map((diagnostic) => (
              <Alert key={translateError(diagnostic)}><AlertDescription>{translateError(diagnostic)}</AlertDescription></Alert>
            ))}
            <h3 className="text-sm font-semibold">{t('Applied changes')}</h3>
            <div aria-label={t("Applied changes")} className="flex flex-col gap-2">
              {(selected.changes || []).map((change, index) => <div key={index} className="rounded-lg border p-2 text-xs">
                <p className="font-medium">{translateError(change.label)}</p>
                {change.before !== undefined ? <p className="break-all text-muted-foreground">{t("Before:")} {change.before}</p> : null}
                <p className="break-all">{t("After:")} {change.after}</p>
              </div>)}
              {!selected.changes?.length ? <p className="text-xs text-muted-foreground">{t("No detailed change record for this request.")}</p> : null}
            </div>
            <details><summary className="cursor-pointer text-sm font-medium">{t("Check against current rules")}</summary>
              <p className="my-2 text-xs text-muted-foreground">{t("Rules above matched at capture. Matching does not guarantee every action ran.")}</p>
              <p className="my-2 text-xs text-muted-foreground">{t("Current conditions, not historical execution or priority. Trigger a new request after editing.")}</p>
              {siteRules.map((rule) => {
                const reasons = explainRuleMatch(rule, origin, selected, __TARGET__ === 'firefox', profiles);
                return <div key={rule.id} className="flex flex-col gap-1 py-2">
                  <Button variant="link" className="justify-start" onClick={() => setDraft(draftFromRule(rule, profiles))}>{rule.name}</Button>
                  <p className="text-xs">{reasons.length ? reasons.map((reason) => translateError(reason)).join(' · ') : t("Conditions match now; see applied changes for execution evidence.")}</p>
                </div>;
              })}
            </details>
            <Separator />
            <details>
              <summary className="cursor-pointer text-xs font-medium">{t("Request headers")}</summary>
              <pre className="mt-2 max-h-28 overflow-auto whitespace-pre-wrap text-xs text-muted-foreground">{JSON.stringify(selected.requestHeaders, null, 2)}</pre>
            </details>
            {selected.responseHeaders ? (
              <details>
                <summary className="cursor-pointer text-xs font-medium">{t("Response headers")}</summary>
                <pre className="mt-2 max-h-28 overflow-auto whitespace-pre-wrap text-xs text-muted-foreground">{JSON.stringify(selected.responseHeaders, null, 2)}</pre>
              </details>
            ) : null}

          </CardContent>
        </Card>
        </div>
      ) : null}
      </TabsContent>
      <TabsContent value="rules" className="min-h-0 overflow-y-auto">
      <section aria-label={t("Rules for this site")} className="min-w-0">
      <Card size="sm" className="data-[size=sm]:[--card-spacing:--spacing(1.5)]">
        <CardHeader className="flex flex-wrap items-center justify-between gap-1">
          <CardTitle aria-live="polite">{t('{enabled} enabled · {disabled} disabled', { enabled: enabledCount, disabled: siteRules.length - enabledCount })}</CardTitle>
          <Button size="xs" variant="ghost" onClick={() => browser.runtime.openOptionsPage()}>{t('Manage rules')}<ExternalLink /></Button>
        </CardHeader>
        <CardContent className="flex flex-col gap-1.5">
          <RuleGroupControls profiles={profiles} rules={siteRules} busy={busy} toggle={(profile, enabled) => {
            setBusy(true); setMessage(null);
            void browser.runtime.sendMessage({ type: 'proxyStateOperation', payload: { kind: 'updateGroup', id: profile.id, enabled } })
              .then(async (response) => { if (!response?.state) throw new Error(response?.error || 'Unable to update rules.'); await sync(); })
              .catch((error) => setMessage(String(error))).finally(() => setBusy(false));
          }} />
          <Button variant="outline" disabled={tabId === null} onClick={() => setDraft({ ...EMPTY_DRAFT, origins: origin })}><Plus data-icon="inline-start" />{t("New rule for this site")}</Button>
          {!siteRules.length ? <><p className="text-sm text-muted-foreground">{t("No rules for this site yet.")}</p><Button variant="outline" onClick={() => setView('requests')}>{t('Start from a request')}</Button></> : null}
          <div className="divide-y">{siteRules.map(rule => {
            const paused = ruleGroup(rule.id, profiles)?.enabled === false;
            const enabled = rule.enabled && !paused;
            const pattern = rule.match.urlPattern;
            const displayPattern = origin && pattern.startsWith(origin + '/') ? pattern.slice(origin.length) : pattern;
            const editLabel = t('Edit {name}', { name: rule.name });
            const note = paused ? t('Group paused') : enabled && needsProxy(rule) && status?.phase !== 'connected' ? t(status?.phase === 'error' ? 'Rule execution needs attention' : 'Preparing enabled rules') : '';
            return <section key={rule.id} aria-label={rule.name} className="flex items-center gap-2 py-1">
              <button type="button" className="group flex min-w-0 flex-1 items-center gap-1 rounded-sm text-left hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
                aria-label={editLabel} onClick={() => setDraft(draftFromRule(rule, profiles))}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium" title={rule.name}>{rule.name}</span>
                  <span className="block truncate text-muted-foreground" title={rule.match.urlPattern}>{rule.match.methods?.join(', ') || t('All methods')} · {displayPattern}</span>
                  {note && <span className="block text-muted-foreground">{note}</span>}
                </span>
                <span className="px-1 text-primary group-hover:underline">{t('Edit')}</span>
              </button>
              <Switch data-tour-target={step === 8 && tour?.ruleId === rule.id} className="mr-1 after:-inset-x-1" checked={enabled} disabled={busy || paused}
                aria-label={t('Enable {name}', { name: rule.name })} title={note || t(enabled ? 'Enabled' : 'Disabled')} onCheckedChange={value => void toggleRule(rule, value)} />
            </section>;
          })}</div>
        </CardContent>
      </Card>
      </section>
      </TabsContent>
      </Tabs>
      <RuleDialog guide={step === 5 ? coach : undefined} profiles={profiles} key={draft?.id || (draft ? 'new' : 'closed')} draft={draft} onOpenChange={(open) => { if (!open) setDraft(null); }} onSaved={async (rule) => { if (rule && view === 'requests') {
        setVerification({ ruleId: rule.id, since: Date.now(), guided: tour?.editing });
        if (tour?.editing) setTour(rule.enabled && rule.actions.some(action => action.type === 'delay' && action.milliseconds > 0) ? { ruleId: rule.id, verifyByReload: tour.action?.reload } : null);
      } else setVerification(null);
      setMessage(null); await sync(); }} />
    </main>
  );
}
