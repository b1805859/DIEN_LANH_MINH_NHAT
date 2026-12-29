'use client';

import { useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import { useMotionBudget } from '@/components/ui/use-motion-budget';
import { ArrowRight, Check, MessageCircle, Wrench } from 'lucide-react';
import { siteContent } from '@/lib/content/site-content';
import styles from './service-symptom-checker.module.css';

/**
 * Interactive symptom multi-select checker on /services/[slug].
 * Lets visitors tick the issues they observe and forwards selected context straight to /contact or Zalo.
 */
export function ServiceSymptomChecker({
  serviceSlug,
  serviceTitle,
  symptoms,
}: {
  serviceSlug: string;
  serviceTitle: string;
  symptoms: string[];
}) {
  const prefersReducedMotion = useMotionBudget() === 'reduced';
  const [selected, setSelected] = useState<string[]>([]);

  if (!symptoms || symptoms.length === 0) return null;

  const toggleSymptom = (symptom: string) => {
    setSelected((prev) =>
      prev.includes(symptom) ? prev.filter((item) => item !== symptom) : [...prev, symptom],
    );
  };

  const noteText =
    selected.length > 0
      ? `${serviceTitle}: ${selected.join(', ')}`
      : `Tư vấn ${serviceTitle}`;

  return (
    <section
      aria-label="Chọn tình trạng thiết bị"
      className={`${styles.checker} my-6 rounded-2xl p-5`}
      data-reveal=""
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 text-[#16357A]">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#0084FF] text-white shadow-[0_4px_12px_-4px_rgb(242 247 255 / 0.5)]">
            <Wrench size={17} aria-hidden="true" />
          </span>
          <div>
            <h2 className="m-0 text-[15.5px] font-bold leading-tight">
              Máy đang gặp tình trạng gì?
            </h2>
            <p className="m-0 text-[13px] text-[#475569]">
              Bạn có thể chọn nhiều tình trạng để trao đổi khi hẹn thợ.
            </p>
          </div>
        </div>
        <AnimatePresence>
          {selected.length > 0 && (
            <motion.button
              key="clear-symptoms"
              type="button"
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.9 }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.95 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              onClick={() => setSelected([])}
              className="min-h-[44px] rounded-full border border-[#DCE8F8] bg-white px-3.5 py-1.5 text-[12.5px] font-bold text-[#16357A] transition-colors hover:bg-[#F2F7FF]"
            >
              Bỏ chọn ({selected.length})
            </motion.button>
          )}
        </AnimatePresence>
      </div>

      <div className="flex flex-wrap gap-2.5" role="group" aria-label="Danh sách tình trạng">
        {symptoms.map((symptom) => {
          const isChecked = selected.includes(symptom);
          return (
            <motion.button
              tabIndex={0}
              key={symptom}
              type="button"
              aria-pressed={isChecked}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
              onClick={() => toggleSymptom(symptom)}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-3.5 py-2 text-left text-[13.5px] font-semibold transition-[background-color,border-color,color,box-shadow] duration-150 ${
                isChecked
                  ? 'border-[#00C2FF] bg-[#EBF8FF] text-[#16357A] shadow-[0_8px_16px_-6px_rgb(22 53 122 / 0.08)]'
                  : 'border-[#DCE8F8] bg-white text-[#16357A] hover:border-[#0084FF] hover:bg-[#F2F7FF]'
              }`}
            >
              <span
                aria-hidden="true"
                className={`grid h-5 w-5 shrink-0 place-items-center rounded-md border transition-colors duration-150 ${
                  isChecked ? 'border-white bg-white/20 text-white' : 'border-[#0084FF] bg-[#F2F7FF]'
                }`}
              >
                <AnimatePresence initial={false}>
                  {isChecked && (
                    <motion.span
                      key="check"
                      initial={prefersReducedMotion ? false : { scale: 0.4, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={prefersReducedMotion ? undefined : { scale: 0.4, opacity: 0 }}
                      transition={{ type: 'spring', stiffness: 480, damping: 24 }}
                      className="inline-flex"
                    >
                      <Check size={13} strokeWidth={3} />
                    </motion.span>
                  )}
                </AnimatePresence>
              </span>
              <span>{symptom}</span>
            </motion.button>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-[#0084FF] pt-4">
        <Link
          href={`/contact?service=${encodeURIComponent(serviceSlug)}&note=${encodeURIComponent(noteText)}#tu-van`}
          className="group inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#FF7A00] px-5 py-2.5 text-[14px] font-bold text-white shadow-[0_8px_20px_-6px_rgba(255,122,0,0.32)] transition duration-200 hover:-translate-y-0.5 hover:bg-[#E56D00]"
        >
          <span>{selected.length > 0 ? `Đặt kiểm tra (${selected.length} lỗi)` : 'Hẹn thợ kiểm tra'}</span>
          <ArrowRight size={16} className="transition-transform duration-200 group-hover:translate-x-1" aria-hidden="true" />
        </Link>
        <a
          href={siteContent.zalo}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#F2F7FF] bg-white px-4 py-2 text-[13.5px] font-bold text-[#16357A] transition duration-200 hover:-translate-y-0.5 hover:bg-[#F2F7FF]"
        >
          <MessageCircle size={16} aria-hidden="true" />
          <span>Gửi tình trạng qua Zalo</span>
        </a>
      </div>
    </section>
  );
}
