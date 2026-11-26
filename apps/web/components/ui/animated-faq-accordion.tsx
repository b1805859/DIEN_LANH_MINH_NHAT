'use client';

import { useId, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useMotionBudget } from '@/components/ui/use-motion-budget';
import { ChevronDown } from 'lucide-react';
import styles from './faq-accordion.module.css';

export interface FaqAccordionItem {
  question: string;
  answer: string;
  category?: string;
}

/**
 * Animated accessible FAQ accordion powered by Framer Motion.
 * Replaces static <details> / flat blocks across /faq and /services/[slug].
 */
export function AnimatedFaqAccordion({
  items,
  defaultOpenIndex = 0,
  expandedAll,
}: {
  items: readonly FaqAccordionItem[];
  defaultOpenIndex?: number | null;
  expandedAll?: boolean | null;
}) {
  const prefersReducedMotion = useMotionBudget() === 'reduced';
  const id = useId();
  const [openIndices, setOpenIndices] = useState<Set<number>>(() =>
    defaultOpenIndex !== null && defaultOpenIndex >= 0 ? new Set([defaultOpenIndex]) : new Set(),
  );

  const isItemOpen = (idx: number) => {
    if (expandedAll === true) return true;
    if (expandedAll === false) return false;
    return openIndices.has(idx);
  };

  const toggleItem = (idx: number) => {
    setOpenIndices((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) {
        next.delete(idx);
      } else {
        next.add(idx);
      }
      return next;
    });
  };

  return (
    <div className={styles.accordion}>
      {items.map((faq, idx) => {
        const open = isItemOpen(idx);
        return (
          <div
            key={faq.question}
            className={styles.item}
            data-open={open}
          >
            <button
              type="button"
              id={`${id}-question-${idx}`}
              aria-controls={`${id}-answer-${idx}`}
              aria-expanded={open}
              onClick={() => toggleItem(idx)}
              className={styles.trigger}
            >
              <span>{faq.question}</span>
              <motion.span
                aria-hidden="true"
                animate={{ rotate: open ? 180 : 0 }}
                transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className={styles.chevron}
              >
                <ChevronDown size={18} />
              </motion.span>
            </button>

            <AnimatePresence initial={false}>
              {open && (
                <motion.div
                  id={`${id}-answer-${idx}`}
                  role="region"
                  aria-labelledby={`${id}-question-${idx}`}
                  initial={prefersReducedMotion ? false : { height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={prefersReducedMotion ? undefined : { height: 0, opacity: 0 }}
                  transition={{ duration: prefersReducedMotion ? 0.12 : 0.22, ease: [0.22, 1, 0.36, 1] }}
                  className="overflow-hidden"
                >
                  <div className={styles.answer}>
                    <p className="m-0">{faq.answer}</p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}
