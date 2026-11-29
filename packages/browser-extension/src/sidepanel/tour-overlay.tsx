import { autoUpdate } from '@floating-ui/dom';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { t } from '@/common/i18n';

// The spotlight is visual only. The highlighted control still receives the real click.
export function TourOverlay({ step, targetId, children }: { step: number; targetId?: string; children: ReactNode }) {
  const card = useRef<HTMLElement>(null);
  const spotlight = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (step === 5) return; // The rule editor owns its modal overlay and focus trap.
    const control = document.querySelector<HTMLElement>('[data-tour-target="true"]');
    const tip = card.current, light = spotlight.current;
    if (!control || !tip || !light) return;
    control.scrollIntoView?.({ block: 'nearest' });
    function place() {
      if (!control || !tip || !light) return;
      const r = control.getBoundingClientRect();
      Object.assign(light.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
      const bottom = innerHeight - tip.offsetHeight - 6;
      const top = r.bottom + 8 <= bottom ? r.bottom + 8 : r.top - tip.offsetHeight - 8;
      tip.style.top = Math.max(6, Math.min(bottom, top)) + 'px';
    }
    return autoUpdate(control, tip, place);
  }, [step, targetId]);
  return <>
    {step !== 5 && <div ref={spotlight} className="tour-spotlight" aria-hidden="true" />}
    <aside ref={card} aria-label={t('Quick tour')} className={'tour-tip' + (step === 5 ? ' tour-tip-editor' : '')}>{children}</aside>
  </>;
}
