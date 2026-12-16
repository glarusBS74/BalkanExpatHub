'use client';

import { useEffect } from 'react';

// Един-единствен слушател за целия сайт: подава позицията на курсора като CSS
// променливи (--glow-x/--glow-y) на картата или бутона под него. Така мекият
// ореол „следва“ мишката без нито един допълнителен React render.
export function PointerGlow() {
  useEffect(() => {
    if (window.matchMedia('(pointer: coarse), (prefers-reduced-motion: reduce)').matches) return;
    let frame = 0;
    const onMove = (e: PointerEvent) => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const el = (e.target as Element | null)?.closest?.<HTMLElement>('[data-glow], .btn-shine');
        if (!el) return;
        const r = el.getBoundingClientRect();
        el.style.setProperty('--glow-x', `${e.clientX - r.left}px`);
        el.style.setProperty('--glow-y', `${e.clientY - r.top}px`);
      });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      cancelAnimationFrame(frame);
    };
  }, []);
  return null;
}
