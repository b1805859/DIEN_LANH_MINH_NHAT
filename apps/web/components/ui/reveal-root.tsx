'use client';

import { useLayoutEffect } from 'react';
import { usePathname } from 'next/navigation';
import {
  getScrollRevealScheduler,
  markRevealSettledOnEnd,
} from '@/components/ui/scroll-reveal-scheduler';

// Bespoke hero, word and Home card entrances keep ownership of their children.
const bespoke =
  '[data-u216-hero], [data-scroll-reveal-skip], [data-u251-card], [data-scroll-copy], [data-scroll-description]';
const excluded = `header.mn-header, .mn-floating, [aria-hidden="true"], .sr-only, [inert], dialog, ${bespoke}`;
const groups = [
  '[data-scroll-reveal-group]',
  '.mn-services-catalog-card',
  '.mn-service-card',
  '.mn-project-card',
  'article:not(.mn-article):not(.mn-editorial-layout > article):not(.mn-detail-layout > article)',
  'form',
  'figure',
  'table',
  'details',
  'nav',
  '[role="group"]',
  '.mn-actions',
  '.mn-verified-map-wrap',
  '.mn-area-selection',
  '.mn-map-source',
  'a:has(img)',
].join(',');
const content = 'h1, h2, h3, h4, p, ul, ol, dl, blockquote, img, iframe, button, a';

/** One calm, paced entrance per content block, shared by every public route and dynamic catalog. */
export function RevealRoot() {
  const pathname = usePathname();

  useLayoutEffect(() => {
    const site = document.querySelector<HTMLElement>('.mn-site');
    if (!site || pathname.startsWith('/admin')) return;

    if (!('IntersectionObserver' in window)) {
      site.querySelectorAll<HTMLElement>('[data-reveal]').forEach((element) => {
        element.dataset.reveal = 'in';
        element.dataset.revealPhase = 'settled';
      });
      return;
    }

    const scheduler = getScrollRevealScheduler();
    scheduler.resetForNavigation();

    const registered = new Map<HTMLElement, () => void>();
    const settledCleanups = new Map<HTMLElement, () => void>();
    const initialRevealValues = new Map<HTMLElement, string>();
    const automatic = new Set<HTMLElement>();
    let frame = 0;
    let disposed = false;

    const cleanupElement = (element: HTMLElement) => {
      registered.get(element)?.();
      registered.delete(element);
      settledCleanups.get(element)?.();
      settledCleanups.delete(element);
    };

    const register = () => {
      frame = 0;
      if (disposed) return;

      // Release detached elements first.
      for (const element of Array.from(registered.keys())) {
        if (site.contains(element)) continue;
        cleanupElement(element);
        automatic.delete(element);
        initialRevealValues.delete(element);
      }

      const candidates = site.querySelectorAll<HTMLElement>(`[data-reveal], ${groups}, ${content}`);
      const selected = new Set<HTMLElement>();
      const toRegister: Array<{ element: HTMLElement; isAuto: boolean }> = [];
      const nestedExplicit: HTMLElement[] = [];

      const hasRevealingAncestor = (el: HTMLElement): boolean => {
        let cursor = el.parentElement;
        while (cursor && cursor !== site) {
          if (selected.has(cursor) || registered.has(cursor) || cursor.hasAttribute('data-reveal')) {
            return true;
          }
          cursor = cursor.parentElement;
        }
        return false;
      };

      // Phase 1: Select non-overlapping targets in document order (parents before children).
      for (const element of candidates) {
        if (registered.has(element) || element.closest(excluded)) continue;
        if (!element.closest('main, footer, [data-scroll-reveal-scope]')) continue;

        if (hasRevealingAncestor(element)) {
          if (element.hasAttribute('data-reveal')) {
            nestedExplicit.push(element);
          }
          continue;
        }

        const hasAttr = element.hasAttribute('data-reveal');
        if (!hasAttr) {
          if (element.querySelector(`${bespoke}, [data-reveal]`)) continue;
          if (element.matches('ul, ol') && element.querySelector('article, [data-u251-card]')) {
            continue;
          }
          if (element.matches('a') && !element.textContent?.trim() && !element.querySelector('img')) {
            continue;
          }
        }

        selected.add(element);
        toRegister.push({ element, isAuto: !hasAttr });
      }

      // Phase 2: Ensure nested explicit [data-reveal] elements inside a revealing parent stay visible.
      for (const element of nestedExplicit) {
        element.dataset.reveal = 'in';
        element.dataset.revealPhase = 'settled';
      }

      // Phase 3: Register every chosen block with the unified velocity-aware scheduler.
      for (const { element, isAuto } of toRegister) {
        if (isAuto) {
          automatic.add(element);
        } else {
          const original = element.getAttribute('data-reveal') ?? '';
          initialRevealValues.set(element, original === 'in' ? '' : original);
        }
        element.dataset.scrollReveal = 'registered';

        const unregister = scheduler.register(element, {
          onPending: () => {
            if (isAuto) {
              element.dataset.reveal = '';
            } else {
              element.dataset.reveal = initialRevealValues.get(element) ?? '';
            }
            element.dataset.revealPhase = 'pending';
          },
          onReveal: ({ immediate }) => {
            if (disposed) return;
            settledCleanups.get(element)?.();
            settledCleanups.delete(element);

            element.dataset.reveal = 'in';
            if (immediate) {
              element.dataset.revealPhase = 'settled';
            } else {
              element.dataset.revealPhase = 'entering';
              const cancelSettled = markRevealSettledOnEnd(
                element,
                () => {
                  settledCleanups.delete(element);
                  if (!disposed && element.isConnected) {
                    element.dataset.revealPhase = 'settled';
                  }
                },
                1050,
              );
              settledCleanups.set(element, cancelSettled);
            }
          },
        });

        registered.set(element, unregister);
      }
    };

    const schedule = (records?: MutationRecord[]) => {
      if (records) {
        let relevant = false;
        for (const record of records) {
          for (const node of record.addedNodes) {
            if (
              node instanceof HTMLElement &&
              node.closest('main, footer, [data-scroll-reveal-scope]')
            ) {
              relevant = true;
              break;
            }
          }
          if (relevant) break;
        }
        if (!relevant) return;
      }
      if (!frame) frame = requestAnimationFrame(register);
    };

    const handleFocusIn = (event: FocusEvent) => {
      if (!(event.target instanceof Element)) return;
      for (const element of registered.keys()) {
        if (element.contains(event.target)) {
          scheduler.revealNow(element, true);
        }
      }
    };

    register();
    const mutations = new MutationObserver(schedule);
    mutations.observe(site, { childList: true, subtree: true });
    site.addEventListener('focusin', handleFocusIn);

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      mutations.disconnect();
      site.removeEventListener('focusin', handleFocusIn);
      for (const element of Array.from(registered.keys())) {
        cleanupElement(element);
        delete element.dataset.scrollReveal;
        delete element.dataset.revealPhase;
        element.style.removeProperty('--mn-reveal-delay');
        if (automatic.has(element)) {
          delete element.dataset.reveal;
        } else {
          const original = initialRevealValues.get(element);
          element.dataset.reveal = original ?? 'in';
        }
      }
    };
  }, [pathname]);

  return null;
}
