import type { ReactNode } from 'react';
import type { IAdvancedProxyStatus } from '@/background/advanced-proxy';
import { toolbarPresentation, TOOLBAR_COLORS } from '@/background/toolbar-state';
import { t, useLocale } from '@/common/i18n';
import { hasActiveQuickControls } from '@/common/quick-controls';
import type { TabRuleSummary } from '@/common/tab-rule-summary';

export function TabStatus({ origin, status, summary, children }: {
  origin: string; status: IAdvancedProxyStatus; summary: TabRuleSummary; children?: ReactNode;
}) {
  const { locale } = useLocale();
  const { state, badge, title } = toolbarPresentation(origin, status, summary.enabledRules ?? 0, locale, summary);
  const recording = badge === 'REC';
  const temporary = state === 'active' && status.phase === 'connected' && (!status.origin || status.origin === origin)
    && status.quickControls && hasActiveQuickControls(status.quickControls);
  const label = state === 'error' ? 'Rule execution needs attention'
    : state === 'connecting' ? (summary.sessionRules ? 'Preparing enabled rules' : 'Connecting…')
    : state === 'active' ? (temporary ? 'Temporary changes active' : 'Saved rules active')
    : summary.pausedRules ? 'Saved rules paused' : 'No traffic changes';
  return <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
    <span className="inline-flex items-center gap-1" title={title}>
      <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: TOOLBAR_COLORS[state] }} />
      {t(label)}
    </span>
    <span className="inline-flex items-center gap-1">
      {recording && <strong className="rounded-sm bg-red-700 px-1 text-[10px] leading-4 text-white">REC</strong>}
      <span>{t(recording ? 'Recording requests' : 'Not recording requests')}</span>
    </span>
    {children}
  </div>;
}
