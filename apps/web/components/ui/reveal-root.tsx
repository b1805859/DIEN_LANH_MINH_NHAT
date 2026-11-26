'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

// Bespoke hero, word and Home card entrances keep ownership of their children.
const bespoke = '[data-u216-hero], [data-scroll-reveal-skip], [data-u251-card], [data-scroll-copy], [data-scroll-description]';
const excluded = `header.mn-header, .mn-floating, [aria-hidden="true"], .sr-only, [inert], dialog, ${bespoke}`;
const groups = [
  '[data-scroll-reveal-group]', '.mn-services-catalog-card', '.mn-service-card', '.mn-project-card',
  'article:not(.mn-article):not(.mn-editorial-layout > article):not(.mn-detail-layout > article)',
  'form', 'figure', 'table', 'details', 'nav', '[role="group"]', '.mn-actions',
  '.mn-verified-map-wrap', '.mn-area-selection', '.mn-map-source',
  'a:has(img)',
].join(',');
const content = 'h1, h2, h3, h4, p, ul, ol, dl, blockquote, img, iframe, button, a';

/** One entrance per content block, shared by every public route and dynamic catalog. */
export function RevealRoot() {
  const pathname = usePathname();
  useEffect(() => {
    const site = document.querySelector<HTMLElement>('.mn-site');
    if (!site || pathname.startsWith('/admin')) return;
    if (!('IntersectionObserver' in window)) {
      site.querySelectorAll<HTMLElement>('[data-reveal]').forEach(element => { element.dataset.reveal = 'in'; });
      return;
    }
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const registered = new Set<HTMLElement>();
    const automatic = new Set<HTMLElement>();
    let frame = 0;
    let disposed = false;

    const reveal = (element: HTMLElement) => {
      element.dataset.reveal = 'in';
      observer.unobserve(element);
    };
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) reveal(entry.target as HTMLElement);
      }
    }, { rootMargin: '0px', threshold: 0 });

    const register = () => {
      frame = 0;
      if (disposed) return;
      const candidates = site.querySelectorAll<HTMLElement>(`[data-reveal], ${groups}, ${content}`);
      for (const element of candidates) {
        if (registered.has(element) || element.closest(excluded)) continue;
        // Only public reading content and explicitly marked footer/CTA groups.
        if (!element.closest('main, footer, [data-scroll-reveal-scope]')) continue;
        const parent = element.parentElement;
        if (parent?.closest('[data-reveal]')) {
          // Older templates marked both a panel and its children. The panel owns the entrance.
          if (element.hasAttribute('data-reveal')) element.dataset.reveal = 'in';
          continue;
        }
        if (!element.hasAttribute('data-reveal')) {
          // Never wrap a custom animated subtree in a second entrance.
          if (element.querySelector(`${bespoke}, [data-reveal]`)) continue;
          if (element.matches('ul, ol') && element.querySelector('article, [data-u251-card]')) continue;
          if (element.matches('a') && !element.textContent?.trim() && !element.querySelector('img')) continue;
          element.dataset.reveal = '';
          automatic.add(element);
        }
        registered.add(element);
        element.dataset.scrollReveal = 'registered';
        // A small bounded cascade; do not accumulate delays down long lists.
        const siblings = parent ? Array.from(parent.children).filter(child => child.matches('[data-reveal]')) : [];
        element.style.setProperty('--mn-reveal-delay', `${Math.min(Math.max(0, siblings.indexOf(element)), 3) * 45}ms`);
        const rect = element.getBoundingClientRect();
        // Do not blank initial/restored viewports or content reached by keyboard focus.
        if (preference.matches || (element.getClientRects().length > 0 && rect.top < window.innerHeight) || element.contains(document.activeElement)) {
          reveal(element);
        } else {
          element.dataset.reveal = '';
          observer.observe(element);
        }
      }
      for (const element of registered) {
        if (site.contains(element)) continue;
        observer.unobserve(element);
        registered.delete(element);
        automatic.delete(element);
      }
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(register); };
    const focus = (event: FocusEvent) => {
      if (!(event.target instanceof Element)) return;
      for (const element of registered) {
        if (element.contains(event.target)) reveal(element);
      }
    };
    const preferenceChange = () => {
      if (preference.matches) for (const element of registered) reveal(element);
    };
    register();
    const mutations = new MutationObserver(schedule);
    mutations.observe(site, { childList: true, subtree: true });
    // CSS-hidden responsive content is observed too and enters when its breakpoint is shown.
    site.addEventListener('focusin', focus);
    preference.addEventListener('change', preferenceChange);
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      mutations.disconnect();
      observer.disconnect();
      site.removeEventListener('focusin', focus);
      preference.removeEventListener('change', preferenceChange);
      for (const element of registered) {
        element.dataset.reveal = 'in';
        delete element.dataset.scrollReveal;
        element.style.removeProperty('--mn-reveal-delay');
      }
      for (const element of automatic) delete element.dataset.reveal;
    };
  }, [pathname]);
  return null;
}
