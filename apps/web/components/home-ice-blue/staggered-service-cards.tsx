// Lucian UX/UI Prompt #251 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#251
'use client';

import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import {
  getScrollRevealScheduler,
  markRevealSettledOnEnd,
} from '@/components/ui/scroll-reveal-scheduler';
import styles from './staggered-service-cards.module.css';

const targetSelector = '[data-u251-card]';

export function StaggeredServiceCards({
  className,
  labelledBy,
  children,
  animateInitiallyVisible = false,
}: {
  className: string;
  labelledBy: string;
  children: ReactNode;
  animateInitiallyVisible?: boolean;
}) {
  const section = useRef<HTMLElement>(null);
  const pathname = usePathname();

  useLayoutEffect(() => {
    const root = section.current;
    if (!root || typeof IntersectionObserver !== 'function') return;

    const scheduler = getScrollRevealScheduler();
    const targets = Array.from(root.querySelectorAll<HTMLElement>(targetSelector));
    const unregisters: Array<() => void> = [];
    const settledCleanups = new Map<HTMLElement, () => void>();
    let disposed = false;

    for (const element of targets) {
      const unregister = scheduler.register(
        element,
        {
          onPending: () => {
            element.dataset.u251State = 'pending';
          },
          onReveal: ({ immediate }) => {
            if (disposed) return;
            settledCleanups.get(element)?.();
            settledCleanups.delete(element);

            if (immediate) {
              element.dataset.u251State = 'settled';
            } else {
              element.dataset.u251State = 'entering';
              const cancelSettled = markRevealSettledOnEnd(
                element,
                () => {
                  settledCleanups.delete(element);
                  if (!disposed && element.isConnected) {
                    element.dataset.u251State = 'settled';
                  }
                },
                1050,
              );
              settledCleanups.set(element, cancelSettled);
            }
          },
        },
        { animateInitiallyVisible },
      );
      unregisters.push(unregister);
    }

    const onFocus = (event: FocusEvent) => {
      if (!(event.target instanceof Element)) return;
      const card = event.target.closest<HTMLElement>(targetSelector);
      if (card) scheduler.revealNow(card, true);
    };
    root.addEventListener('focusin', onFocus);

    return () => {
      disposed = true;
      root.removeEventListener('focusin', onFocus);
      for (const unregister of unregisters) unregister();
      for (const cancel of settledCleanups.values()) cancel();
      settledCleanups.clear();
      for (const element of targets) delete element.dataset.u251State;
    };
  }, [animateInitiallyVisible, pathname]);

  return (
    <section
      ref={section}
      className={`${className} ${styles.u251}`}
      aria-labelledby={labelledBy}
      data-scroll-reveal-scope
    >
      {children}
    </section>
  );
}
