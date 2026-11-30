import { SiteTrustControls } from './site-trust-controls';
import { t, translateError, initializeLocale, useLocale } from '@/common/i18n';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { initializeTheme } from '@/common/theme';
import { AlertCircle, ArrowUpRight, Settings, Activity, Pin, PinOff } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { BrandMark } from '@/components/brand-mark';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { EMPTY_QUICK_CONTROLS, hasActiveQuickControls } from '@/common/quick-controls';
import { TabStatus } from '@/components/tab-status';
import { RuleGroupControls } from '@/components/rule-group-controls';
import { UpgradeNotice } from '@/components/upgrade-notice';
import { isRuleEnabled, ruleGroup, type IProxyRule } from '@/common/proxy-state';
import { useViewModel } from './view-model';
import '@/common/tailwind.css';
import './style.scss';

function App() {
  useLocale();
  const vm = useViewModel();
  const [delay, setDelay] = useState(1000);
  const disabled = !vm.isSupported || vm.busy || vm.phase === 'connecting';
  const enabled = vm.siteRules.filter(rule => isRuleEnabled(rule, vm.profiles));
  const preview = enabled.slice(0, 2).map(rule => rule.name).join(' · ');
  const { recording } = vm;
  const sessionError = vm.phase === 'error';
  const error = vm.error || (sessionError ? vm.status?.error || t('Rule execution needs attention') : null);
  const temporary = hasActiveQuickControls(vm.quickControls);
  const sessionAction = vm.phase === 'connecting' ? 'Cancel connection' : sessionError ? (vm.summary.sessionRules ? 'Retry rules' : 'Retry connection') : recording ? 'Stop recording requests' : 'Start recording requests';
  const scope = (rule: IProxyRule) => ruleGroup(rule.id, vm.profiles)?.enabled === false ? t('Group paused') : !rule.enabled ? t('Disabled') : t('Enabled · matching pages');

  return (
    <main className="flex min-h-full flex-col gap-1 bg-background px-2 py-1 text-foreground">
      <header className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <BrandMark />
          <div className="min-w-0">
            <h1 className="text-sm font-semibold">Wireflip</h1>
          </div>
        </div>
        <Button size="icon-sm" variant="ghost" aria-label={t('Open settings')} onClick={vm.gotoOptionsPage}><Settings /></Button>
      </header>

      <UpgradeNotice onViewRules={vm.gotoOptionsPage} onViewRecovery={vm.gotoOptionsPage} />

      {error ? <Alert variant="destructive">
        <AlertCircle /><AlertTitle>{t(sessionError ? 'Rule execution needs attention' : 'Action failed')}</AlertTitle>
        <AlertDescription>{translateError(error)}</AlertDescription>
        {!sessionError ? <Button size="xs" variant="ghost" onClick={vm.clearError}>{t('Dismiss')}</Button> : null}
      </Alert> : null}

      <section className="border-b px-1 py-1" aria-label={t('Current tab')}>
        <div className="control-row">
          <p className="min-w-0 flex-1 truncate text-sm font-medium" title={vm.origin}>{vm.origin || t(vm.ready ? 'Select an HTTP or HTTPS tab.' : 'Loading…')}</p>
          <Button className="ml-auto" size="xs" variant="ghost" disabled={!vm.isSupported || (vm.busy && vm.phase !== 'connecting')} title={__TARGET__ === 'chrome' && !recording && vm.phase === 'disabled' ? t('Chrome shows a debugging banner while Wireflip records this tab.') : undefined} onClick={vm.toggleSession}>{t(sessionAction)}</Button>
        </div>
        {vm.isSupported && vm.status && <TabStatus origin={vm.origin} status={vm.status} summary={vm.summary} />}
        {enabled.length > 0 && <details className="mt-0.5 min-w-0 text-xs text-muted-foreground">
          <summary className="cursor-pointer truncate" title={preview}>
            <span>{t('Enabled rules ({count})', { count: enabled.length })}</span> · {preview}{enabled.length > 2 && ' …'}
          </summary>
          <ul className="max-h-24 overflow-auto pl-3">{enabled.map(rule => <li className="break-words" key={rule.id}>{rule.name}</li>)}</ul>
        </details>}
        {temporary && !enabled.length && <p className="text-xs text-muted-foreground">{t('Enabled rules ({count})', { count: 0 })}</p>}
        {vm.summary.pausedGroups.length ? <p className="mt-1 text-xs text-muted-foreground">{t('Paused groups: {count}', { count: vm.summary.pausedGroups.length })} · {t('Individual switches are preserved')}</p> : null}
        {recording && <p className="mt-1 text-xs text-muted-foreground">{t('Repeat an action on the page, then open the request list below.')}</p>}
        <Button className="mt-1 w-full" size="sm" disabled={disabled} onClick={vm.openInspector}><Activity />{t('Open request panel')}<ArrowUpRight /></Button>
      </section>

      <section aria-labelledby="quick-heading">
        <div className="control-row text-xs">
          <h2 id="quick-heading" className="font-semibold">{t('Temporary changes')}</h2>
          <Button size="xs" variant="ghost" disabled={disabled || !temporary} onClick={() => vm.setQuickControls(EMPTY_QUICK_CONTROLS)}>{t('Reset temporary changes')}</Button>
        </div>
        <div className="mt-1 divide-y">
          <div className="py-0.5">
            <div className="control-row min-h-7">
              <span className="text-sm">{t('CORS repair')}</span>
              <Switch aria-label={t('CORS repair')} checked={vm.quickControls.cors} disabled={disabled} onCheckedChange={(cors) => vm.setQuickControls({ cors })} />
            </div>
            {vm.quickControls.cors && <div className="control-row min-h-6 pl-3 text-xs text-muted-foreground">
              <span>{t('Allow credentials')}</span>
              <Switch size="sm" aria-label={t('Allow credentials')} checked={vm.quickControls.credentials} disabled={disabled || !vm.quickControls.cors} onCheckedChange={(credentials) => vm.setQuickControls({ credentials })} />
            </div>}
          </div>
          {__TARGET__ === 'chrome' ? <div className="control-row min-h-7" title={t('Bypass HTTP cache for this tab. Does not clear stored data or bypass service workers.')}>
            <span className="text-sm">{t('Disable cache')}</span>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">HTTP</span>
              <Switch aria-label={t('Disable cache')} checked={vm.quickControls.disableCache} disabled={disabled} onCheckedChange={(disableCache) => vm.setQuickControls({ disableCache })} />
            </div>
          </div> : null}
          <div className="control-row min-h-7" title="Fetch / XHR">
            <span className="text-sm">{t('Request delay')}</span>
            <div className="flex shrink-0 items-center gap-2">
              <select className="rounded-md border bg-background px-1.5 py-1 text-xs" aria-label={t('Delay duration')} disabled={disabled} value={vm.quickControls.delayMs || delay} onChange={(event) => {
                const milliseconds = Number(event.target.value); setDelay(milliseconds);
                if (vm.quickControls.delayMs) void vm.setQuickControls({ delayMs: milliseconds });
              }}>
                <option value={500}>500 ms</option><option value={1000}>1 s</option><option value={3000}>3 s</option>
              </select>
              <Switch aria-label={t('Request delay')} checked={!!vm.quickControls.delayMs} disabled={disabled} onCheckedChange={(enabled) => {
                if (!enabled) setDelay(vm.quickControls.delayMs || delay);
                void vm.setQuickControls({ delayMs: enabled ? delay : 0 });
              }} />
            </div>
          </div>
          <div className="control-row min-h-7" title="Fetch / XHR">
            <span className="text-sm">{t('Simulate failure')}</span>
            <div className="flex items-center gap-2"><span className="text-xs text-muted-foreground">Fetch / XHR</span>
              <Switch aria-label={t('Simulate failure')} checked={vm.quickControls.failure} disabled={disabled} onCheckedChange={(failure) => vm.setQuickControls({ failure })} />
            </div>
          </div>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">{t('Only this tab. Reset anytime.')}</p>
        <p className="mt-1 text-xs text-muted-foreground">{t(__TARGET__ === 'chrome' ? 'Recording or turning on a temporary change shows Chrome’s debugging banner.' : 'Firefox CORS: response headers only.')}</p>
      </section>

      <RuleGroupControls profiles={vm.profiles} rules={vm.siteRules} busy={disabled} toggle={(profile, enabled) => void vm.toggleGroup(profile, enabled)} />
      <section className="border-t pt-1" aria-labelledby="pinned-heading">
        <div className="flex items-center justify-between gap-2">
          <h2 id="pinned-heading" className="text-xs font-semibold">{t(vm.pinnedRules.length ? 'Pinned rules' : 'Rules')}</h2>
          <Button size="xs" variant="ghost" onClick={vm.gotoOptionsPage}>{t('Manage rules')}<ArrowUpRight /></Button>
        </div>
        {vm.pinnedRules.length ? <div className="mt-1 divide-y">{vm.pinnedRules.map((rule) => <div className="control-row py-1" key={rule.id}>
          <div className="min-w-0 flex-1"><p className="break-words text-sm font-medium">{rule.name}</p><p className="control-description">{scope(rule)}</p></div>
          <Switch aria-label={rule.name} checked={isRuleEnabled(rule, vm.profiles)} disabled={disabled || ruleGroup(rule.id, vm.profiles)?.enabled === false} onCheckedChange={(enabled) => vm.toggleRule(rule, enabled)} />
          <Button size="icon-xs" variant="ghost" aria-label={t('Unpin {name}', { name: rule.name })} disabled={disabled} onClick={() => vm.pinRule(rule.id, false)}><PinOff /></Button>
        </div>)}</div> : null}
        {vm.pinnableRules.length ? <details className="mt-2 text-xs">
          <summary className="cursor-pointer text-muted-foreground">{t('Choose pinned rules')}</summary>
          <div className="mt-2 space-y-1">{vm.pinnableRules.map((rule) => <div className="control-row" key={rule.id}>
            <span className="min-w-0 break-words">{rule.name}</span>
            <Button size="icon-xs" variant={vm.pinnedIds.includes(rule.id) ? 'secondary' : 'ghost'} aria-label={t(vm.pinnedIds.includes(rule.id) ? 'Unpin {name}' : 'Pin {name}', { name: rule.name })} disabled={disabled} onClick={(event) => {
              const picker = event.currentTarget.closest('details');
              void vm.pinRule(rule.id, !vm.pinnedIds.includes(rule.id)).then(() => { if (picker) picker.open = false; });
            }}><Pin /></Button>
          </div>)}</div>
        </details> : null}
        {vm.legacyCorsRules.length ? <details className="mt-2 text-xs">
          <summary className="cursor-pointer text-muted-foreground">{t('Existing site CORS rules')}</summary>
          {vm.legacyCorsRules.map((rule) => <div className="control-row mt-2" key={rule.id}>
            <div className="min-w-0"><p className="break-words">{rule.name}</p><p className="control-description">{scope(rule)}</p></div>
            <Switch aria-label={rule.name} checked={isRuleEnabled(rule, vm.profiles)} disabled={disabled || ruleGroup(rule.id, vm.profiles)?.enabled === false} onCheckedChange={(enabled) => vm.toggleRule(rule, enabled)} />
          </div>)}
        </details> : null}
      </section>
      <SiteTrustControls origin={vm.origin} access={vm.siteAccess} disabled={disabled} onTrustChange={vm.setSiteTrust} />
    </main>
  );
}

void Promise.all([initializeLocale(), initializeTheme()]).then(() => createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>));
