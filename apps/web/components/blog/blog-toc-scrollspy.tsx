'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Copy, ListFilter } from 'lucide-react';

export interface TocSection {
  id: string;
  title: string;
}

/**
 * Sticky ScrollSpy Table of Contents + Copy Article Link for /blog/[slug].
 * Maintains >= 44px touch targets for every jump item.
 */
export function BlogTocScrollSpy({
  sections,
  shareUrl,
}: {
  sections: TocSection[];
  shareUrl: string;
}) {
  const [motionPreference, setMotionPreference] = useState({ ready: false, reduced: false });
  const [activeId, setActiveId] = useState<string>(sections[0]?.id ?? '');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updatePreference = () => {
      setMotionPreference({ ready: true, reduced: preference.matches });
    };

    updatePreference();
    preference.addEventListener('change', updatePreference);
    return () => preference.removeEventListener('change', updatePreference);
  }, []);

  const shouldAnimate = motionPreference.ready && !motionPreference.reduced;

  useEffect(() => {
    if (!sections.length) return;
    const headings = sections
      .map((item) => document.getElementById(item.id))
      .filter((el): el is HTMLElement => Boolean(el));

    if (!headings.length || typeof IntersectionObserver !== 'function') return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.find((entry) => entry.isIntersecting);
        if (visible?.target?.id) {
          setActiveId(visible.target.id);
        }
      },
      { rootMargin: '-18% 0px -65% 0px', threshold: 0.05 },
    );

    headings.forEach((heading) => observer.observe(heading));
    return () => observer.disconnect();
  }, [sections]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2400);
    } catch {
      setCopied(false);
    }
  };

  return (
    <aside className="mn-editorial-toc text-sm text-[#334155]" data-reveal="">
      <div className="rounded-2xl border border-[#0084FF] bg-[#F2F7FF] p-4 shadow-[0_12px_26px_-16px_rgb(242 247 255 / 0.16)] lg:sticky lg:top-28">
        <div className="mb-2 flex items-center gap-2 font-bold text-[#16357A]">
          <ListFilter size={16} className="text-[#0084FF]" aria-hidden="true" />
          <span>Mục lục bài viết</span>
        </div>

        <nav aria-label="Mục lục bài viết" className="flex flex-col gap-1">
          {sections.map((section) => {
            const isActive = activeId === section.id;
            return (
              <a
                key={section.id}
                href={`#${section.id}`}
                onClick={() => setActiveId(section.id)}
                className={`relative flex min-h-[44px] items-center rounded-xl px-3 py-2 text-[13.5px] leading-snug transition-colors ${
                  isActive
                    ? 'font-semibold text-[#0084FF]'
                    : 'font-normal text-[#0084FF] hover:bg-white hover:text-[#16357A]'
                }`}
              >
                {isActive && shouldAnimate && (
                  <motion.span
                    layoutId="blog-toc-active"
                    aria-hidden="true"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-xl border border-[#F2F7FF] bg-white shadow-sm"
                  />
                )}
                {isActive && !shouldAnimate && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 rounded-xl border border-[#F2F7FF] bg-white shadow-sm"
                  />
                )}
                <span className="relative z-10">{section.title}</span>
              </a>
            );
          })}
        </nav>

        <motion.button
          type="button"
          whileTap={shouldAnimate ? { scale: 0.97 } : undefined}
          onClick={handleCopy}
          className="mt-3 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#DCE8F8] bg-white px-3.5 py-2 text-[13px] font-bold text-[#16357A] transition-colors hover:border-[#0084FF] hover:bg-[#F2F7FF]"
        >
          <AnimatePresence mode="wait" initial={false}>
            {copied ? (
              <motion.span
                key="copied"
                initial={shouldAnimate ? { scale: 0.6, opacity: 0 } : false}
                animate={{ scale: 1, opacity: 1 }}
                exit={shouldAnimate ? { opacity: 0 } : undefined}
                transition={shouldAnimate ? { type: 'spring', stiffness: 460, damping: 24 } : { duration: 0 }}
                className="inline-flex"
              >
                <Check size={15} className="text-emerald-600" />
              </motion.span>
            ) : (
              <motion.span
                key="copy"
                initial={shouldAnimate ? { scale: 0.8, opacity: 0 } : false}
                animate={{ scale: 1, opacity: 1 }}
                exit={shouldAnimate ? { opacity: 0 } : undefined}
                transition={shouldAnimate ? { duration: 0.14 } : { duration: 0 }}
                className="inline-flex"
              >
                <Copy size={15} />
              </motion.span>
            )}
          </AnimatePresence>
          <span>{copied ? 'Đã sao chép liên kết' : 'Sao chép liên kết'}</span>
        </motion.button>
      </div>
    </aside>
  );
}
