import { autoUpdate } from '@floating-ui/dom';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { t } from '@/common/i18n';

// The spotlight is visual only. The highlighted control still receives the real click.
export function TourOverlay({ step, targetId, children }: { step: number; targetId?: string; children: ReactNode }) {
  const card = useRef<HTMLElement>(null);
  const spotlight = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const control = document.querySelector<HTMLElement>('[data-tour-target="true"]');
    const tip = card.current, light = spotlight.current;
    if (!control || !tip) return;
    control.scrollIntoView?.({ block: 'nearest' });
    function place() {
      if (!control || !tip) return;
      const r = control.getBoundingClientRect();
      if (light) Object.assign(light.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
      const below = step !== 5 && (r.bottom + tip.offsetHeight + 14 <= innerHeight - 6 || r.top < tip.offsetHeight + 20);
      if (step !== 5) {
        const top = below ? r.bottom + 14 : r.top - tip.offsetHeight - 14;
        tip.style.top = Math.max(6, Math.min(innerHeight - tip.offsetHeight - 6, top)) + 'px';
      }
      tip.dataset.side = below ? 'below' : 'above';
      const x = r.left + r.width / 2 - tip.getBoundingClientRect().left;
      tip.style.setProperty('--arrow-x', Math.max(8, Math.min(tip.clientWidth - 8, x)) + 'px');
    }
    return autoUpdate(control, tip, place);
  }, [step, targetId]);
  return <>
    {step !== 5 && <div ref={spotlight} className="tour-spotlight" aria-hidden="true" />}
    <aside ref={card} aria-label={t('Quick tour')} className={'tour-tip' + (step === 5 ? ' tour-tip-editor' : '')}>{children}</aside>
  </>;
}
