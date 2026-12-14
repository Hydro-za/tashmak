'use client';
import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';

export default function AutoRefresh({ seconds = 45 }: { seconds?: number }) {
  const router = useRouter();
  const lastInteraction = useRef(0);

  useEffect(() => {
    const markInteraction = () => { lastInteraction.current = Date.now(); };
    const activityEvents = ['pointerdown', 'keydown', 'input', 'focusin', 'touchstart'] as const;
    activityEvents.forEach(event => document.addEventListener(event, markInteraction, { passive: true }));
    lastInteraction.current = Date.now();

    const id = setInterval(() => {
      const active = document.activeElement;
      const focused = active instanceof HTMLElement && (
        active.matches('input,select,textarea,[contenteditable="true"]') ||
        !!active.closest('form')
      );
      const pending = document.querySelector(
        '.overlay,[role="dialog"],[aria-expanded="true"],[aria-busy="true"],[data-pending="true"]'
      );
      const recentlyActive = Date.now() - lastInteraction.current < 30_000;

      if (document.visibilityState === 'visible' && navigator.onLine && !focused && !pending && !recentlyActive) {
        router.refresh();
      }
    }, seconds * 1000);

    return () => {
      clearInterval(id);
      activityEvents.forEach(event => document.removeEventListener(event, markInteraction));
    };
  }, [router, seconds]);

  return null;
}
