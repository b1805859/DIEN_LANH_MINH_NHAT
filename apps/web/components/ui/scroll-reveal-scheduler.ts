'use client';

export type RevealMode = {
  immediate: boolean;
};

export type RevealCallbacks = {
  onPending: () => void;
  onReveal: (mode: RevealMode) => void;
};

export type RevealOptions = {
  /** Animate even when already in the initial viewport (e.g. first-screen chooser tiles). */
  animateInitiallyVisible?: boolean;
};

type RegisteredTarget = {
  element: HTMLElement;
  callbacks: RevealCallbacks;
  options: RevealOptions;
  state: 'uninitialized' | 'pending' | 'queued' | 'scheduled' | 'revealed';
  enteredAt: number;
  timerId: number | null;
};

const TRIGGER_ROOT_MARGIN = '0px 0px -12% 0px';
const INITIAL_FOLD_RATIO = 0.88;
const FAST_VELOCITY_PX_PER_MS = 1.1;
const NORMAL_BATCH_MS = 28;
const FAST_SETTLE_MS = 95;
const MAX_PENDING_WAIT_MS = 175;
const WAVE_STEP_MS = 95;
const MAX_WAVE_SPAN_MS = 440;
const MAX_SLOT_LOOKAHEAD_MS = 260;
const BOTTOM_EDGE_TOLERANCE_PX = 64;

class ScrollRevealScheduler {
  private targets = new Map<HTMLElement, RegisteredTarget>();
  private uninitialized = new Set<RegisteredTarget>();
  private pendingVisible = new Set<RegisteredTarget>();
  private observer: IntersectionObserver | null = null;
  private preference: MediaQueryList | null = null;
  private activationRaf1: number | null = null;
  private activationRaf2: number | null = null;
  private flushTimer: number | null = null;
  private settleTimer: number | null = null;
  private resizeTimer: number | null = null;
  private lastScrollY = 0;
  private lastScrollTime = 0;
  private scrollVelocity = 0;
  private nextSlotTime = 0;
  private suppressScroll = false;
  private active = false;

  /**
   * Call during route transitions (before Next.js ScrollAndFocusHandler resets window.scrollY)
   * so stale scroll velocity, timers, and wave slots from the previous page never bleed over.
   */
  resetForNavigation() {
    if (typeof window === 'undefined') return;
    if (this.flushTimer !== null) {
      window.clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.settleTimer !== null) {
      window.clearTimeout(this.settleTimer);
      this.settleTimer = null;
    }
    if (this.resizeTimer !== null) {
      window.clearTimeout(this.resizeTimer);
      this.resizeTimer = null;
    }
    this.pendingVisible.clear();
    this.scrollVelocity = 0;
    this.nextSlotTime = 0;
    this.suppressScroll = true;
    this.scheduleActivation();
  }

  register(
    element: HTMLElement,
    callbacks: RevealCallbacks,
    options: RevealOptions = {},
  ): () => void {
    if (typeof window === 'undefined') return () => {};

    this.unregister(element);

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion || !('IntersectionObserver' in window)) {
      callbacks.onReveal({ immediate: true });
      return () => {};
    }

    const activeEl = document.activeElement;
    if (activeEl && element.contains(activeEl)) {
      callbacks.onReveal({ immediate: true });
      return () => {};
    }

    const hasBox = element.getClientRects().length > 0;
    const vh = window.innerHeight || 800;

    // Use document-relative top (immune to the previous route's window.scrollY before Next.js
    // resets scroll to 0) to keep genuine first-screen content immediately crisp with zero flash.
    if (hasBox && !options.animateInitiallyVisible && !element.closest('footer')) {
      const rect = element.getBoundingClientRect();
      const docTop = rect.top + window.scrollY;
      const docBottom = rect.bottom + window.scrollY;
      const isInInitialViewport =
        (docTop < vh * INITIAL_FOLD_RATIO && docBottom > 0) ||
        (docTop >= 0 && docBottom <= vh);
      if (isInInitialViewport) {
        callbacks.onReveal({ immediate: true });
        return () => {};
      }
    }

    // Hide synchronously before first paint, then defer IntersectionObserver attachment until
    // after React's commit phase + Next.js's ScrollAndFocusHandler have finalized window.scrollY.
    this.ensureActive();
    const entry: RegisteredTarget = {
      element,
      callbacks,
      options,
      state: 'uninitialized',
      enteredAt: 0,
      timerId: null,
    };
    callbacks.onPending();
    this.targets.set(element, entry);
    this.uninitialized.add(entry);
    this.scheduleActivation();

    return () => this.unregister(element);
  }

  revealNow(element: HTMLElement, immediate = true) {
    const entry = this.targets.get(element);
    if (!entry) return;
    this.finishTarget(entry, immediate);
  }

  private scheduleActivation() {
    if (this.activationRaf1 !== null || this.activationRaf2 !== null) return;
    this.activationRaf1 = window.requestAnimationFrame(() => {
      this.activationRaf1 = null;
      this.activationRaf2 = window.requestAnimationFrame(() => {
        this.activationRaf2 = null;
        this.activateUninitialized();
      });
    });
  }

  private activateUninitialized() {
    this.suppressScroll = false;
    this.lastScrollY = window.scrollY;
    this.lastScrollTime = performance.now();
    this.scrollVelocity = 0;

    if (this.uninitialized.size === 0) return;

    const batch = Array.from(this.uninitialized);
    this.uninitialized.clear();

    const vh = window.innerHeight || 800;
    const now = performance.now();
    const snapshots: Array<{
      entry: RegisteredTarget;
      hasBox: boolean;
      rect: DOMRect | null;
    }> = [];

    // Phase 1: Batch all layout reads using the finalized scroll position of the current route.
    for (const entry of batch) {
      if (entry.state === 'revealed') continue;
      if (!entry.element.isConnected) {
        this.unregister(entry.element);
        continue;
      }
      const hasBox = entry.element.getClientRects().length > 0;
      snapshots.push({
        entry,
        hasBox,
        rect: hasBox ? entry.element.getBoundingClientRect() : null,
      });
    }

    // Phase 2: Categorize against the true current viewport and attach IntersectionObserver.
    let queuedInitial = false;
    for (const { entry, hasBox, rect } of snapshots) {
      if (entry.state === 'revealed') continue;

      if (hasBox && rect) {
        // Already above the current scroll position (e.g. #hash jump or browser back restoration).
        if (rect.bottom <= 0) {
          this.finishTarget(entry, true);
          continue;
        }
        // Inside the initial viewport fold on the settled scroll position (including compact
        // elements sitting completely inside the bottom 12% on shorter screens like 13" laptops).
        const isInInitialViewport =
          (rect.top < vh * INITIAL_FOLD_RATIO && rect.bottom > 0) ||
          (rect.top >= 0 && rect.bottom <= vh);
        if (isInInitialViewport) {
          if (entry.options.animateInitiallyVisible) {
            entry.state = 'queued';
            entry.enteredAt = now;
            this.pendingVisible.add(entry);
            queuedInitial = true;
            continue;
          }
          this.finishTarget(entry, true);
          continue;
        }
      }

      entry.state = 'pending';
      this.observer?.observe(entry.element);
    }

    if (queuedInitial) {
      this.scheduleFlush(90);
    }

    // If the page is short enough that we're already at the bottom, ensure tail elements reveal.
    if (this.isNearDocumentBottom()) {
      this.sweepTargets(now, true);
    }
  }

  private unregister(element: HTMLElement) {
    const entry = this.targets.get(element);
    if (!entry) return;
    if (entry.timerId !== null) {
      window.clearTimeout(entry.timerId);
      entry.timerId = null;
    }
    this.uninitialized.delete(entry);
    this.pendingVisible.delete(entry);
    this.observer?.unobserve(element);
    this.targets.delete(element);
    if (this.targets.size === 0) {
      this.teardown();
    }
  }

  private finishTarget(entry: RegisteredTarget, immediate: boolean) {
    if (entry.state === 'revealed') return;
    entry.state = 'revealed';
    if (entry.timerId !== null) {
      window.clearTimeout(entry.timerId);
      entry.timerId = null;
    }
    this.uninitialized.delete(entry);
    this.pendingVisible.delete(entry);
    this.observer?.unobserve(entry.element);
    this.targets.delete(entry.element);
    entry.callbacks.onReveal({ immediate });
    if (this.targets.size === 0) {
      this.teardown();
    }
  }

  private ensureActive() {
    if (this.active) return;
    this.active = true;
    this.lastScrollY = window.scrollY;
    this.lastScrollTime = performance.now();
    this.scrollVelocity = 0;

    this.observer = new IntersectionObserver(this.handleIntersection, {
      rootMargin: TRIGGER_ROOT_MARGIN,
      threshold: 0.01,
    });

    this.preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.preference.addEventListener('change', this.handlePreferenceChange);
    window.addEventListener('scroll', this.handleScroll, { passive: true });
    window.addEventListener('resize', this.handleResize, { passive: true });
  }

  private teardown() {
    if (!this.active) return;
    this.active = false;
    this.observer?.disconnect();
    this.observer = null;
    this.preference?.removeEventListener('change', this.handlePreferenceChange);
    this.preference = null;
    window.removeEventListener('scroll', this.handleScroll);
    window.removeEventListener('resize', this.handleResize);
    if (this.activationRaf1 !== null) {
      window.cancelAnimationFrame(this.activationRaf1);
      this.activationRaf1 = null;
    }
    if (this.activationRaf2 !== null) {
      window.cancelAnimationFrame(this.activationRaf2);
      this.activationRaf2 = null;
    }
    if (this.flushTimer !== null) {
      window.clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.settleTimer !== null) {
      window.clearTimeout(this.settleTimer);
      this.settleTimer = null;
    }
    if (this.resizeTimer !== null) {
      window.clearTimeout(this.resizeTimer);
      this.resizeTimer = null;
    }
    this.uninitialized.clear();
    this.pendingVisible.clear();
    this.nextSlotTime = 0;
    this.scrollVelocity = 0;
    this.suppressScroll = false;
  }

  private handlePreferenceChange = (event: MediaQueryListEvent) => {
    if (!event.matches) return;
    const remaining = Array.from(this.targets.values());
    for (const entry of remaining) {
      this.finishTarget(entry, true);
    }
  };

  private handleIntersection = (entries: IntersectionObserverEntry[]) => {
    if (this.suppressScroll) return;
    const now = performance.now();
    let queuedAny = false;

    for (const ioEntry of entries) {
      const element = ioEntry.target as HTMLElement;
      const entry = this.targets.get(element);
      if (!entry || entry.state === 'revealed' || entry.state === 'uninitialized') continue;

      if (!element.isConnected) {
        this.unregister(element);
        continue;
      }

      if (ioEntry.isIntersecting) {
        if (entry.state === 'pending') {
          entry.state = 'queued';
          entry.enteredAt = now;
          this.pendingVisible.add(entry);
          queuedAny = true;
        }
        continue;
      }

      // If the user flicked fast enough to scroll completely past this element, reveal it silently.
      if (ioEntry.boundingClientRect.bottom <= 0 && ioEntry.boundingClientRect.height > 0) {
        this.finishTarget(entry, true);
        continue;
      }

      // If it exited back below the trigger zone before revealing (user scrolled back up), reset to pending.
      if (entry.state === 'queued' && ioEntry.boundingClientRect.top > window.innerHeight * 0.94) {
        entry.state = 'pending';
        entry.enteredAt = 0;
        this.pendingVisible.delete(entry);
      }
    }

    if (queuedAny) {
      const isScrollingFast =
        now - this.lastScrollTime < 90 && this.scrollVelocity >= FAST_VELOCITY_PX_PER_MS;
      this.scheduleFlush(isScrollingFast ? FAST_SETTLE_MS : NORMAL_BATCH_MS);
    }
  };

  private handleScroll = () => {
    if (this.suppressScroll) return;
    const now = performance.now();
    const y = window.scrollY;
    const dt = Math.max(8, now - this.lastScrollTime);
    const instantVelocity = Math.abs(y - this.lastScrollY) / dt;
    this.scrollVelocity = this.scrollVelocity * 0.45 + instantVelocity * 0.55;
    this.lastScrollY = y;
    this.lastScrollTime = now;

    if (this.settleTimer !== null) {
      window.clearTimeout(this.settleTimer);
    }
    this.settleTimer = window.setTimeout(this.handleScrollSettle, FAST_SETTLE_MS);

    // Near the very bottom of the page, allow footer/tail elements that cannot cross -12% to queue smoothly.
    if (this.isNearDocumentBottom()) {
      this.sweepTargets(now, true);
    }
  };

  private handleScrollSettle = () => {
    this.settleTimer = null;
    if (this.suppressScroll) return;
    this.scrollVelocity = 0;
    const now = performance.now();
    this.sweepTargets(now, this.isNearDocumentBottom());
    if (this.pendingVisible.size > 0) {
      this.flush();
    }
  };

  private handleResize = () => {
    if (this.suppressScroll) return;
    if (this.resizeTimer !== null) {
      window.clearTimeout(this.resizeTimer);
    }
    this.resizeTimer = window.setTimeout(() => {
      this.resizeTimer = null;
      if (this.suppressScroll) return;
      this.sweepTargets(performance.now(), this.isNearDocumentBottom());
      if (this.pendingVisible.size > 0) {
        this.flush();
      }
    }, 120);
  };

  private isNearDocumentBottom(): boolean {
    const vh = window.innerHeight || 800;
    const scrollBottom = window.scrollY + vh;
    const docHeight = document.documentElement.scrollHeight;
    return scrollBottom >= docHeight - BOTTOM_EDGE_TOLERANCE_PX;
  }

  /**
   * Sweep targets on settle / bottom-of-page / resize so:
   * 1) Elements skipped completely above the viewport during a fast flick are revealed silently.
   * 2) Elements sitting in the visible trigger zone (or bottom edge at max scroll) are queued cleanly.
   */
  private sweepTargets(now: number, allowBottomEdge: boolean) {
    const vh = window.innerHeight || 800;
    const triggerLine = allowBottomEdge ? vh - 4 : vh * INITIAL_FOLD_RATIO;
    const snapshots: Array<{ entry: RegisteredTarget; rect: DOMRect }> = [];

    for (const entry of this.targets.values()) {
      if (entry.state === 'revealed' || entry.state === 'uninitialized') continue;
      if (!entry.element.isConnected) {
        this.unregister(entry.element);
        continue;
      }
      if (entry.element.getClientRects().length === 0) continue;
      snapshots.push({ entry, rect: entry.element.getBoundingClientRect() });
    }

    let queuedAny = false;
    for (const { entry, rect } of snapshots) {
      if (rect.bottom <= 0) {
        this.finishTarget(entry, true);
        continue;
      }
      if (
        entry.state === 'pending' &&
        ((rect.top <= triggerLine && rect.bottom > 0) || (rect.top >= 0 && rect.bottom <= vh))
      ) {
        entry.state = 'queued';
        entry.enteredAt = now;
        this.pendingVisible.add(entry);
        queuedAny = true;
      }
    }

    if (queuedAny) {
      this.scheduleFlush(NORMAL_BATCH_MS);
    }
  }

  private scheduleFlush(delayMs: number) {
    if (this.flushTimer !== null) {
      window.clearTimeout(this.flushTimer);
    }
    this.flushTimer = window.setTimeout(() => {
      this.flushTimer = null;
      this.flush();
    }, delayMs);
  }

  private flush() {
    if (this.suppressScroll || this.pendingVisible.size === 0) return;
    const now = performance.now();

    // While scrolling fast, defer briefly so components unfold smoothly as the viewport settles
    // instead of firing mid-blur, while honoring a strict max-wait cap so nothing ever lags.
    const isScrollingFast =
      now - this.lastScrollTime < 90 && this.scrollVelocity >= FAST_VELOCITY_PX_PER_MS;
    if (isScrollingFast) {
      let oldestEntered = now;
      for (const entry of this.pendingVisible) {
        if (entry.enteredAt < oldestEntered) oldestEntered = entry.enteredAt;
      }
      const remainingCap = MAX_PENDING_WAIT_MS - (now - oldestEntered);
      if (remainingCap > 16) {
        this.scheduleFlush(Math.min(FAST_SETTLE_MS, remainingCap));
        return;
      }
    }

    const batch = Array.from(this.pendingVisible);
    this.pendingVisible.clear();

    const vh = window.innerHeight || 800;
    const nearBottom = this.isNearDocumentBottom();
    const visibleWave: Array<{ entry: RegisteredTarget; top: number; left: number }> = [];
    const aboveViewport: RegisteredTarget[] = [];

    // Phase 1: Batch all layout reads before any writes.
    for (const entry of batch) {
      if (entry.state === 'revealed' || entry.state === 'uninitialized') continue;
      if (!entry.element.isConnected) {
        this.unregister(entry.element);
        continue;
      }
      if (entry.element.getClientRects().length === 0) {
        entry.state = 'pending';
        entry.enteredAt = 0;
        continue;
      }
      const rect = entry.element.getBoundingClientRect();
      if (rect.bottom <= 16) {
        aboveViewport.push(entry);
      } else if (!nearBottom && rect.top > vh * 0.96 && rect.bottom > vh) {
        // User scrolled back up before this item revealed; keep it waiting below.
        entry.state = 'pending';
        entry.enteredAt = 0;
      } else {
        visibleWave.push({ entry, top: rect.top, left: rect.left });
      }
    }

    // Phase 2: Silently reveal elements already scrolled past above the viewport.
    for (const entry of aboveViewport) {
      this.finishTarget(entry, true);
    }

    if (visibleWave.length === 0) return;

    // Sort visible elements in natural reading order: top-to-bottom rows, then left-to-right.
    visibleWave.sort((a, b) => {
      const rowDiff = Math.round(a.top / 48) - Math.round(b.top / 48);
      if (rowDiff !== 0) return rowDiff;
      return a.left - b.left;
    });

    const count = visibleWave.length;
    const step =
      count > 1 ? Math.min(WAVE_STEP_MS, Math.floor(MAX_WAVE_SPAN_MS / (count - 1))) : 0;
    const baseTime = Math.min(Math.max(now, this.nextSlotTime), now + MAX_SLOT_LOOKAHEAD_MS);

    visibleWave.forEach(({ entry }, index) => {
      entry.state = 'scheduled';
      const delay = Math.max(0, Math.round(baseTime - now) + index * step);
      if (delay === 0) {
        this.finishTarget(entry, false);
        return;
      }
      entry.timerId = window.setTimeout(() => {
        entry.timerId = null;
        if (this.suppressScroll || !entry.element.isConnected || entry.state === 'revealed') return;
        const rect = entry.element.getBoundingClientRect();
        const currentVh = window.innerHeight || 800;
        if (rect.bottom <= 0) {
          this.finishTarget(entry, true);
        } else if (!this.isNearDocumentBottom() && rect.top > currentVh + 40) {
          // User scrolled far back up before this wave item fired; return to pending.
          entry.state = 'pending';
          entry.enteredAt = 0;
        } else {
          this.finishTarget(entry, false);
        }
      }, delay);
    });

    this.nextSlotTime = baseTime + Math.min(count * Math.max(step, 70), 340);
  }
}

let singleton: ScrollRevealScheduler | null = null;

export function getScrollRevealScheduler(): ScrollRevealScheduler {
  if (!singleton) {
    singleton = new ScrollRevealScheduler();
  }
  return singleton;
}

/**
 * Helper to transition a revealed element cleanly from an animated "entering" phase
 * to a "settled" resting phase so hover/press micro-interactions stay crisp.
 */
export function markRevealSettledOnEnd(
  element: HTMLElement,
  onSettled: () => void,
  fallbackMs = 960,
): () => void {
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    element.removeEventListener('transitionend', handleEnd);
    window.clearTimeout(timer);
    onSettled();
  };
  const handleEnd = (event: TransitionEvent) => {
    if (event.target !== element) return;
    if (event.propertyName === 'transform' || event.propertyName === 'opacity') {
      finish();
    }
  };
  element.addEventListener('transitionend', handleEnd);
  const timer = window.setTimeout(finish, fallbackMs);
  return () => {
    if (done) return;
    done = true;
    element.removeEventListener('transitionend', handleEnd);
    window.clearTimeout(timer);
  };
}
