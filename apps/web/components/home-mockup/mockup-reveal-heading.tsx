'use client';

import { useLayoutEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { HeroWords } from '@/components/home-ice-blue/hero-words';
import { getScrollRevealScheduler } from '@/components/ui/scroll-reveal-scheduler';

export function MockupRevealHeading({
  id,
  firstLine,
  secondLine,
  accent,
  accentClassName,
  className,
}: {
  id?: string;
  firstLine: string;
  secondLine?: string;
  accent?: string;
  accentClassName?: string;
  className?: string;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const pathname = usePathname();

  useLayoutEffect(() => {
    const element = headingRef.current;
    if (!element || typeof IntersectionObserver !== 'function') return;

    const scheduler = getScrollRevealScheduler();
    const unregister = scheduler.register(element, {
      onPending: () => {
        element.dataset.scrollCopy = 'pending';
      },
      onReveal: () => {
        element.dataset.scrollCopy = 'in';
      },
    });

    return () => {
      unregister();
    };
  }, [pathname]);

  const firstWordCount = firstLine.trim().split(/\s+/).length;

  return (
    <h2
      ref={headingRef}
      id={id}
      className={className}
      aria-label={accent ? `${firstLine} ${accent}` : secondLine ? `${firstLine} ${secondLine}` : firstLine}
      data-scroll-copy="in"
    >
      <HeroWords text={firstLine} />
      {accent && (
        <>
          {' '}
          <span className={accentClassName}>
            <HeroWords text={accent} start={firstWordCount} />
          </span>
        </>
      )}
      {secondLine ? (
        <>
          {' '}
          <br />
          <HeroWords text={secondLine} start={firstWordCount} />
        </>
      ) : null}
    </h2>
  );
}
