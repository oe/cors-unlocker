import { autoUpdate } from '@floating-ui/dom';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { t } from '@/common/i18n';

// Keep native clicks and keyboard input on the controls used by this step.
export function TourOverlay({ step, targetId, children }: { step: number; targetId?: string; children: ReactNode }) {
  const card = useRef<HTMLElement>(null);
  const spotlight = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const control = document.querySelector<HTMLElement>('[data-tour-target="true"]');
    const tip = card.current, light = spotlight.current;
    if (!control || !tip) return;
    const scope = tip.closest<HTMLElement>('[role="dialog"], main');
    const delay = scope?.querySelector<HTMLElement>('[data-tour-editor="true"] input[type="number"]');
    const allowed = [control, tip, ...(light ? [light] : []), ...(delay ? [delay] : [])];
    const disabled = new Set<HTMLElement>();
    // Watch only the ancestors shared with allowed controls, never the live request rows.
    const observer = new MutationObserver(records => {
      for (const record of records) restrict(record.target as Element);
      for (const el of disabled) if (!el.isConnected) disabled.delete(el);
    });
    function restrict(parent: Element) {
      observer.observe(parent, { childList: true });
      for (const child of parent.children) {
        if (!(child instanceof HTMLElement) || child.inert || allowed.includes(child)) continue;
        if (allowed.some(el => child.contains(el))) restrict(child);
        else { child.inert = true; disabled.add(child); }
      }
    }
    if (scope) restrict(scope);
    // Saving a guided rule can render the next step before the dialog releases the panel.
    const focusTarget = delay ?? control;
    const focusWhenVisible = () => {
      const hidden = focusTarget.closest('[aria-hidden="true"]');
      if (hidden) {
        visibility.observe(hidden, { attributes: true, attributeFilter: ['aria-hidden'] });
        return;
      }
      visibility.disconnect();
      focusTarget.focus({ preventScroll: true });
    };
    const visibility = new MutationObserver(focusWhenVisible);
    focusWhenVisible();
    control.scrollIntoView?.({ block: 'nearest' });
    function place() {
      if (!control || !tip) return;
      const box = control.getBoundingClientRect();
      if (light) {
        const l = box.left - 2, t = box.top - 2, b = box.bottom + 2, right = box.right + 2;
        light.style.clipPath = `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${l}px ${t}px, ${right}px ${t}px, ${right}px ${b}px, ${l}px ${b}px, ${l}px ${t}px)`;
      }
      const preferAbove = step === 3 && box.top >= tip.offsetHeight + 16;
      const below = !preferAbove && step !== 5 && (box.bottom + tip.offsetHeight + 10 <= innerHeight - 6 || box.top < tip.offsetHeight + 16);
      if (step !== 5) {
        const top = below ? box.bottom + 10 : box.top - tip.offsetHeight - 10;
        tip.style.top = Math.max(6, Math.min(innerHeight - tip.offsetHeight - 6, top)) + 'px';
      }
      tip.dataset.side = below ? 'below' : 'above';
      const x = box.left + box.width / 2 - tip.getBoundingClientRect().left;
      tip.style.setProperty('--arrow-x', Math.max(8, Math.min(tip.clientWidth - 8, x)) + 'px');
    }
    const stop = autoUpdate(control, tip, place);
    return () => {
      stop();
      observer.disconnect();
      visibility.disconnect();
      for (const el of disabled) el.inert = false;
    };
  }, [step, targetId]);
  return <>
    {step !== 5 && <div ref={spotlight} className="tour-spotlight" aria-hidden="true" />}
    <aside ref={card} aria-label={t('Quick tour')} className={'tour-tip' + (step === 5 ? ' tour-tip-editor' : '')}>{children}</aside>
  </>;
}
