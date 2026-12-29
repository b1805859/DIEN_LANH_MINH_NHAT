'use client';

import { useEffect, useRef, type CSSProperties } from 'react';
import { Sparkles } from 'lucide-react';
import { useMotionBudget } from '@/components/ui/use-motion-budget';
import styles from './home-brand-marquee.module.css';

type BrandEntry = {
  name: string;
  color: string;
  wordClass: string;
};

const BRANDS: BrandEntry[] = [
  {
    name: 'DAIKIN',
    color: '#F2F7FF',
    wordClass: styles.wDaikin,
  },
  {
    name: 'Panasonic',
    color: '#F2F7FF',
    wordClass: styles.wPanasonic,
  },
  {
    name: 'LG',
    color: '#a50034',
    wordClass: styles.wLg,
  },
  {
    name: 'SAMSUNG',
    color: '#0084FF',
    wordClass: styles.wSamsung,
  },
  {
    name: 'Electrolux',
    color: '#16357A',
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
  },
  {
    name: 'SHARP',
    color: '#e60012',
    wordClass: styles.wSharp,
  },
  {
    name: 'AQUA',
    color: '#F2F7FF',
    wordClass: styles.wAqua,
  },
  {
    name: 'CASPER',
    color: '#16357A',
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
    let isVisible = false;

    const measure = () => {
      halfWidth = primaryList.offsetWidth;
    };

    const stopLoop = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      lastTime = 0;
    };

    const startLoop = () => {
      if (rafId || !isVisible || document.hidden) return;
      lastTime = 0;
      rafId = window.requestAnimationFrame(frame);
    };

    const resizeObserver =
      typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    resizeObserver?.observe(primaryList);

    const io =
      typeof IntersectionObserver === 'function'
        ? new IntersectionObserver(
            ([entry]) => {
              isVisible = entry ? entry.isIntersecting : true;
              if (isVisible) startLoop();
              else stopLoop();
            },
            { rootMargin: '80px 0px' },
          )
        : null;
    if (io) {
      io.observe(marquee);
    } else {
      isVisible = true;
    }

    const onVisibilityChange = () => {
      if (document.hidden) stopLoop();
      else startLoop();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const frame = (now: number) => {
      rafId = 0;
      if (!isVisible || document.hidden) return;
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
      rafId = window.requestAnimationFrame(frame);
    };

    if (isVisible) startLoop();

    return () => {
      stopLoop();
      document.removeEventListener('visibilitychange', onVisibilityChange);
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
          <span className={`${styles.word} ${brand.wordClass}`}>{brand.name}</span>
        </li>
      ))}
    </ul>
  );

  return (
    <section
      className={styles.section}
      aria-labelledby="home-brands-heading"
    >
      <div className={styles.container}>
        <div className={styles.band} data-reveal="up">
          <div className={styles.header}>
            <div className={styles.headerLeft}>
              <span className={styles.badge}>
                <Sparkles size={13.5} strokeWidth={2.3} aria-hidden="true" />
                <span>Đa dạng thương hiệu</span>
              </span>
              <h2 id="home-brands-heading" className={styles.title}>
                Sửa chữa &amp; bảo trì độc lập nhiều dòng máy Inverter lẫn tiêu chuẩn
              </h2>
            </div>
            <p className={styles.note}>Đơn vị độc lập (không phải trung tâm ủy quyền hãng)</p>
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
