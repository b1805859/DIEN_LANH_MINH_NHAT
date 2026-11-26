'use client';

import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { Sparkles } from 'lucide-react';
import { useMotionBudget } from '@/components/ui/use-motion-budget';
import styles from './home-brand-marquee.module.css';

type BrandEntry = {
  name: string;
  color: string;
  wordClass: string;
  emblem?: ReactNode;
};

const BRANDS: BrandEntry[] = [
  {
    name: 'DAIKIN',
    color: '#0097e0',
    wordClass: styles.wDaikin,
  },
  {
    name: 'Panasonic',
    color: '#0046a8',
    wordClass: styles.wPanasonic,
  },
  {
    name: 'LG',
    color: '#a50034',
    wordClass: styles.wLg,
    emblem: (
      <span className={styles.lgBadge} aria-hidden="true">
        LG
      </span>
    ),
  },
  {
    name: 'SAMSUNG',
    color: '#1428a0',
    wordClass: styles.wSamsung,
  },
  {
    name: 'Electrolux',
    color: '#011e41',
    wordClass: styles.wElectrolux,
  },
  {
    name: 'TOSHIBA',
    color: '#e61e1e',
    wordClass: styles.wToshiba,
  },
  {
    name: 'MITSUBISHI',
    color: '#cc0000',
    wordClass: styles.wMitsubishi,
    emblem: (
      <svg viewBox="0 0 24 24" className={styles.mitsuMark} fill="currentColor" aria-hidden="true">
        <polygon points="12,2.5 15.6,9 12,13.5 8.4,9" />
        <polygon points="12,13.8 19.4,13.8 22,19.8 14.8,19.8" />
        <polygon points="12,13.8 4.6,13.8 2,19.8 9.2,19.8" />
      </svg>
    ),
  },
  {
    name: 'SHARP',
    color: '#e60012',
    wordClass: styles.wSharp,
  },
  {
    name: 'AQUA',
    color: '#0077c8',
    wordClass: styles.wAqua,
  },
  {
    name: 'CASPER',
    color: '#0b2442',
    wordClass: styles.wCasper,
  },
];

const BASE_SPEED = 28; // px/s gentle glide matching u421

export function HomeBrandMarquee() {
  const prefersReducedMotion = useMotionBudget() === 'reduced';
  const marqueeRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const primaryListRef = useRef<HTMLUListElement>(null);
  const targetSpeedRef = useRef(BASE_SPEED);

  useEffect(() => {
    const marquee = marqueeRef.current;
    const track = trackRef.current;
    const primaryList = primaryListRef.current;
    if (!marquee || !track || !primaryList) return;

    if (prefersReducedMotion) {
      track.style.transform = '';
      return;
    }

    let rafId = 0;
    let x = 0;
    let velocity = BASE_SPEED;
    let lastTime = 0;
    let halfWidth = primaryList.offsetWidth;
    let isVisible = true;

    const measure = () => {
      halfWidth = primaryList.offsetWidth;
    };

    const resizeObserver =
      typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    resizeObserver?.observe(primaryList);

    const io =
      typeof IntersectionObserver === 'function'
        ? new IntersectionObserver(
            ([entry]) => {
              isVisible = entry ? entry.isIntersecting : true;
              if (isVisible) lastTime = 0;
            },
            { rootMargin: '80px 0px' },
          )
        : null;
    io?.observe(marquee);

    const frame = (now: number) => {
      if (isVisible) {
        const dt = lastTime ? Math.min(0.05, (now - lastTime) / 1000) : 0;
        lastTime = now;
        if (!halfWidth) halfWidth = primaryList.offsetWidth;
        const target = targetSpeedRef.current;
        velocity += (target - velocity) * Math.min(1, dt * 3.2);
        if (Math.abs(velocity - target) < 0.05) {
          velocity = target;
        }
        if (velocity !== 0) {
          x -= velocity * dt;
          if (halfWidth > 0 && x <= -halfWidth) {
            x += halfWidth;
          }
          track.style.transform = `translate3d(${x.toFixed(2)}px, 0, 0)`;
        }
      }
      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      io?.disconnect();
    };
  }, [prefersReducedMotion]);

  const renderBrandList = (duplicate: boolean) => (
    <ul
      ref={duplicate ? undefined : primaryListRef}
      className={styles.list}
      aria-hidden={duplicate || undefined}
      aria-label={duplicate ? undefined : 'Các thương hiệu thiết bị điện lạnh hỗ trợ'}
    >
      {BRANDS.map((brand) => (
        <li
          key={duplicate ? `dup-${brand.name}` : brand.name}
          className={styles.item}
          style={{ '--brand-color': brand.color } as CSSProperties}
          tabIndex={duplicate ? undefined : 0}
        >
          {brand.emblem}
          <span className={`${styles.word} ${brand.wordClass}`}>{brand.name}</span>
        </li>
      ))}
    </ul>
  );

  return (
    <section
      className={styles.section}
      aria-labelledby="home-brands-heading"
      data-scroll-reveal-skip
    >
      <div className={styles.container}>
        <div className={styles.band}>
          <div className={styles.header}>
            <div className={styles.headerLeft}>
              <span className={styles.badge}>
                <Sparkles size={13.5} strokeWidth={2.3} aria-hidden="true" />
                <span>Đa dạng thương hiệu</span>
              </span>
              <h2 id="home-brands-heading" className={styles.title}>
                Sửa chữa &amp; bảo trì thiết bị Inverter lẫn dòng tiêu chuẩn
              </h2>
            </div>
            <p className={styles.note}>Máy lạnh · Máy giặt · Tủ lạnh · Nước nóng</p>
          </div>

          <div
            ref={marqueeRef}
            className={`${styles.marquee} ${prefersReducedMotion ? styles.marqueeStatic : ''}`}
            onPointerEnter={() => {
              targetSpeedRef.current = 0;
            }}
            onPointerLeave={() => {
              targetSpeedRef.current = BASE_SPEED;
            }}
            onFocus={() => {
              targetSpeedRef.current = 0;
            }}
            onBlur={() => {
              targetSpeedRef.current = BASE_SPEED;
            }}
          >
            <div ref={trackRef} className={styles.track}>
              {renderBrandList(false)}
              {!prefersReducedMotion && renderBrandList(true)}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
