'use client';

import { useEffect, useId, useRef, useState } from 'react';
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from 'framer-motion';

const THEME_STORAGE_KEY = 'mn-theme';
const COLOR_SCHEME_QUERY = '(prefers-color-scheme: dark)';
const LIGHT_THEME_COLOR = '#F2F7FF';
const DARK_THEME_COLOR = '#141923';

function getSystemPrefersDark(): boolean {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.(COLOR_SCHEME_QUERY).matches);
}

function getStoredTheme(): 'dark' | 'light' | null {
  try {
    const value = window.localStorage.getItem(THEME_STORAGE_KEY);
    return value === 'dark' || value === 'light' ? value : null;
  } catch {
    return null;
  }
}

function resolveThemeDark(stored: 'dark' | 'light' | null = getStoredTheme()): boolean {
  if (stored === 'dark') return true;
  if (stored === 'light') return false;
  return getSystemPrefersDark();
}

function applyTheme(dark: boolean) {
  const root = document.documentElement;
  root.classList.toggle('dark', dark);
  root.dataset.theme = dark ? 'dark' : 'light';
  const color = dark ? DARK_THEME_COLOR : LIGHT_THEME_COLOR;
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((meta) => {
    meta.content = color;
  });
}

const SUN_DOT_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];

function DottedSunIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
      <circle cx="12" cy="12" r="4.1" />
      {SUN_DOT_ANGLES.map((deg) => {
        const rad = (deg * Math.PI) / 180;
        const cx = Number((12 + Math.cos(rad) * 8.15).toFixed(2));
        const cy = Number((12 + Math.sin(rad) * 8.15).toFixed(2));
        return <circle key={deg} cx={cx} cy={cy} r="1.15" />;
      })}
    </svg>
  );
}

function MoonWavesIcon() {
  const maskId = useId();
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" aria-hidden="true">
      <defs>
        <mask id={maskId}>
          <rect width="24" height="24" fill="white" />
          <path
            d="M4.6 14.4Q6.45 13.1 8.3 14.4T12 14.4T15.7 14.4T19.4 14.4"
            stroke="black"
            strokeWidth="3.1"
            strokeLinecap="round"
          />
          <rect x="0" y="14.4" width="24" height="9.6" fill="black" />
        </mask>
      </defs>
      <path
        d="M12.4 4.5A6.1 6.1 0 0 0 7.2 13.4L17.8 12.8Q18.4 12.1 18.0 11.1A4.8 4.8 0 0 1 12.4 4.5Z"
        fill="currentColor"
        mask={`url(#${maskId})`}
      />
      <path
        d="M4.6 14.4Q6.45 13.1 8.3 14.4T12 14.4T15.7 14.4T19.4 14.4"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
      />
      <path
        d="M7.6 17.85Q9.15 16.65 10.7 17.85T13.8 17.85T16.9 17.85"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function ThemeToggle() {
  const [isDark, setIsDark] = useState(false);
  const [ready, setReady] = useState(false);
  const prefersReducedMotion = useReducedMotion();
  const reducedMotionRef = useRef(prefersReducedMotion);
  reducedMotionRef.current = prefersReducedMotion;
  const progress = useMotionValue(0);
  const animRef = useRef<ReturnType<typeof animate> | null>(null);

  const thumbX = useTransform(progress, (p) => `calc(${p.toFixed(4)} * var(--mn-toggle-travel))`);
  const negThumbX = useTransform(progress, (p) => `calc(${(-p).toFixed(4)} * var(--mn-toggle-travel))`);
  const flightGlow = useTransform(progress, (p) => 0.12 * Math.sin(p * Math.PI));

  useEffect(() => {
    const dark = resolveThemeDark();
    setIsDark(dark);
    progress.jump(dark ? 1 : 0);
    applyTheme(dark);
    setReady(true);

    const syncFromExternal = (nextDark: boolean) => {
      setIsDark(nextDark);
      applyTheme(nextDark);
      animRef.current?.stop();
      if (reducedMotionRef.current) {
        progress.jump(nextDark ? 1 : 0);
      } else {
        animRef.current = animate(progress, nextDark ? 1 : 0, {
          type: 'spring',
          stiffness: 260,
          damping: 24,
          mass: 0.95,
        });
      }
    };

    const onStorage = (event: StorageEvent) => {
      if (event.key !== THEME_STORAGE_KEY) return;
      const stored =
        event.newValue === 'dark' || event.newValue === 'light' ? event.newValue : null;
      syncFromExternal(resolveThemeDark(stored));
    };

    const mediaQuery = window.matchMedia?.(COLOR_SCHEME_QUERY);
    const onSystemThemeChange = (event: MediaQueryListEvent) => {
      if (getStoredTheme() !== null) return;
      syncFromExternal(event.matches);
    };

    window.addEventListener('storage', onStorage);
    if (mediaQuery) {
      if (typeof mediaQuery.addEventListener === 'function') {
        mediaQuery.addEventListener('change', onSystemThemeChange);
      } else {
        mediaQuery.addListener(onSystemThemeChange);
      }
    }

    return () => {
      window.removeEventListener('storage', onStorage);
      if (mediaQuery) {
        if (typeof mediaQuery.removeEventListener === 'function') {
          mediaQuery.removeEventListener('change', onSystemThemeChange);
        } else {
          mediaQuery.removeListener(onSystemThemeChange);
        }
      }
      animRef.current?.stop();
    };
  }, [progress]);

  const toggleTheme = () => {
    const nextDark = !isDark;
    setIsDark(nextDark);
    applyTheme(nextDark);

    animRef.current?.stop();
    if (prefersReducedMotion) {
      progress.jump(nextDark ? 1 : 0);
    } else {
      animRef.current = animate(progress, nextDark ? 1 : 0, {
        type: 'spring',
        stiffness: 260,
        damping: 24,
        mass: 0.95,
      });
    }

    try {
      if (nextDark === getSystemPrefersDark()) {
        window.localStorage.removeItem(THEME_STORAGE_KEY);
      } else {
        window.localStorage.setItem(THEME_STORAGE_KEY, nextDark ? 'dark' : 'light');
      }
    } catch {
      /* Ignore storage quota or private mode restrictions. */
    }
  };

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      onClick={toggleTheme}
      className="mn-theme-toggle"
      data-theme={isDark ? 'dark' : 'light'}
      data-ready={ready ? 'true' : 'false'}
      aria-label={isDark ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'}
      title={isDark ? 'Đang dùng chế độ Tối – bấm để chuyển Sáng' : 'Đang dùng chế độ Sáng – bấm để chuyển Tối'}
    >
      <motion.span
        className="mn-theme-toggle-shell"
        aria-hidden="true"
        whileTap={prefersReducedMotion ? undefined : { scale: 0.95 }}
        transition={{ duration: 0.12 }}
      >
        <span className="mn-theme-toggle-well">
          <span className="mn-theme-toggle-track-icons">
            <span className="mn-theme-toggle-slot mn-theme-toggle-sun">
              <DottedSunIcon />
            </span>
            <span className="mn-theme-toggle-slot mn-theme-toggle-moon">
              <MoonWavesIcon />
            </span>
          </span>

          <motion.span
            className="mn-theme-toggle-thumb"
            style={ready ? { x: thumbX } : undefined}
          >
            <motion.span
              className="mn-theme-toggle-thumb-bloom"
              style={{ opacity: flightGlow }}
            />
            <motion.span
              className="mn-theme-toggle-thumb-icons"
              style={ready ? { x: negThumbX } : undefined}
            >
              <span className="mn-theme-toggle-slot mn-theme-toggle-slot-active">
                <DottedSunIcon />
              </span>
              <span className="mn-theme-toggle-slot mn-theme-toggle-slot-active">
                <MoonWavesIcon />
              </span>
            </motion.span>
          </motion.span>
        </span>
      </motion.span>
    </button>
  );
}
