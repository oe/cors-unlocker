import type { ReactNode } from 'react';
import type { IAdvancedProxyStatus } from '@/background/advanced-proxy';
import { toolbarPresentation, TOOLBAR_COLORS } from '@/background/toolbar-state';
import { t, useLocale } from '@/common/i18n';
import type { IProxyRule } from '@/common/proxy-state';
import { hasActiveQuickControls } from '@/common/quick-controls';
import type { TabRuleSummary } from '@/common/tab-rule-summary';

export function TabStatus({ origin, status, summary, enabled, children }: {
  origin: string; status: IAdvancedProxyStatus; summary: TabRuleSummary; enabled: IProxyRule[]; children?: ReactNode;
}) {
  const { locale } = useLocale();
  const { state, badge, title } = toolbarPresentation(origin, status, enabled.length, locale, summary);
  const recording = badge === 'REC';
  const temporary = state === 'active' && status.phase === 'connected' && (!status.origin || status.origin === origin)
    && status.quickControls && hasActiveQuickControls(status.quickControls);
  const label = state === 'error' ? 'Rule execution needs attention'
    : state === 'connecting' ? (summary.sessionRules ? 'Preparing enabled rules' : 'Connecting…')
    : state === 'active' ? (temporary ? 'Temporary changes active' : 'Saved rules active')
    : summary.pausedRules ? 'Saved rules paused' : 'No traffic changes';
  const preview = enabled.slice(0, 2).map(rule => rule.name).join(' · ');
  return <div className="min-w-0 text-xs text-muted-foreground">
    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
      <span className="inline-flex items-center gap-1" title={title}>
        <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: TOOLBAR_COLORS[state] }} />
        {t(label)}
      </span>
      <span className="inline-flex items-center gap-1">
        {recording && <strong className="rounded-sm bg-red-700 px-1 text-[10px] leading-4 text-white">REC</strong>}
        <span>{t(recording ? 'Recording requests' : 'Not recording requests')}</span>
      </span>
      {!enabled.length && children}
    </div>
    {temporary && !enabled.length && <p>{t('Enabled rules ({count})', { count: 0 })}</p>}
    {enabled.length > 0 && <div className="mt-0.5 flex items-start gap-1">
      <details className="min-w-0 flex-1 self-center">
        <summary className="cursor-pointer truncate" title={preview}>
          <span>{t('Enabled rules ({count})', { count: enabled.length })}</span> · {preview}{enabled.length > 2 && ' …'}
        </summary>
        <ul className="max-h-24 overflow-auto pl-3">{enabled.map(rule => <li className="break-words" key={rule.id}>{rule.name}</li>)}</ul>
      </details>
      {children}
    </div>}
  </div>;
}
