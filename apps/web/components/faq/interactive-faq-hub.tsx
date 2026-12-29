'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import { useMotionBudget } from '@/components/ui/use-motion-budget';
import { ArrowRight, CheckCircle2, Expand, Minimize2, PhoneCall, Search, Sparkles } from 'lucide-react';
import { AnimatedFaqAccordion, type FaqAccordionItem } from '@/components/ui/animated-faq-accordion';
import { siteContent } from '@/lib/content/site-content';
import styles from './interactive-faq-hub.module.css';

const FAQ_CATEGORIES = [
  { id: 'all', label: 'Tất cả câu hỏi' },
  { id: 'consultation', label: 'Tư vấn và báo giá' },
  { id: 'ac', label: 'Máy lạnh' },
  { id: 'appliances', label: 'Tủ lạnh và máy giặt' },
  { id: 'warranty', label: 'Bảo hành và khu vực' },
] as const;

type FaqCategoryId = (typeof FAQ_CATEGORIES)[number]['id'];

function classifyFaq(question: string, answer: string): FaqCategoryId {
  const text = `${question} ${answer}`.toLowerCase();
  if (/máy lạnh|điều hòa|ga|vệ sinh/.test(text)) return 'ac';
  if (/tủ lạnh|máy giặt|nóng lạnh|điện nước/.test(text)) return 'appliances';
  if (/bảo hành|khu vực|cần thơ|quận|ninh kiều|cái răng|bình thủy/.test(text)) return 'warranty';
  return 'consultation';
}

function normalizeVietnamese(str: string) {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .toLowerCase();
}

export function InteractiveFaqHub({ faqs }: { faqs: readonly FaqAccordionItem[] }) {
  const prefersReducedMotion = useMotionBudget() === 'reduced';
  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<FaqCategoryId>('all');
  const [expandedAll, setExpandedAll] = useState<boolean | null>(null);

  const enrichedFaqs = useMemo(
    () =>
      faqs.map((faq) => ({
        ...faq,
        categoryId: classifyFaq(faq.question, faq.answer),
      })),
    [faqs],
  );

  const filteredFaqs = useMemo(() => {
    const q = normalizeVietnamese(query.trim());
    return enrichedFaqs.filter((item) => {
      const catMatch = activeCategory === 'all' || item.categoryId === activeCategory;
      if (!catMatch) return false;
      if (!q) return true;
      return normalizeVietnamese(`${item.question} ${item.answer}`).includes(q);
    });
  }, [activeCategory, enrichedFaqs, query]);

  return (
    <div className={`${styles.hub} space-y-6`}>
      <div className={styles.toolbar} data-reveal="">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <label className="relative block flex-1">
            <span className="sr-only">Tìm nhanh câu hỏi</span>
            <Search
              size={18}
              aria-hidden="true"
              className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#0084FF]"
            />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Tìm câu hỏi (vd: bảo hành, bảng giá, vệ sinh máy lạnh...)"
              className="min-h-[48px] w-full rounded-xl border border-[#0084FF] bg-white pl-11 pr-4 text-[15px] text-[#16357A] placeholder:text-[#475569] transition-[border-color,box-shadow] duration-150 focus:border-[#0084FF] focus:outline-none focus:ring-2 focus:ring-[#F2F7FF]/30"
            />
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <motion.button
              type="button"
              whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
              onClick={() => setExpandedAll((prev) => (prev === true ? null : true))}
              aria-pressed={expandedAll === true}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#0084FF] bg-white px-3.5 py-2 text-[13px] font-bold text-[#16357A] transition-colors hover:bg-[#F2F7FF]"
            >
              <Expand size={15} aria-hidden="true" />
              <span>Mở tất cả</span>
            </motion.button>
            <motion.button
              type="button"
              whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
              onClick={() => setExpandedAll(false)}
              aria-pressed={expandedAll === false}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#0084FF] bg-white px-3.5 py-2 text-[13px] font-bold text-[#16357A] transition-colors hover:bg-[#F2F7FF]"
            >
              <Minimize2 size={15} aria-hidden="true" />
              <span>Thu gọn</span>
            </motion.button>
          </div>
        </div>

        <div
          className="mt-4 flex flex-wrap gap-2"
          role="group"
          aria-label="Lọc câu hỏi theo nhóm"
        >
          {FAQ_CATEGORIES.map((category) => {
            const isActive = activeCategory === category.id;
            return (
              <motion.button
                tabIndex={0}
                key={category.id}
                type="button"
                aria-pressed={isActive}
                whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
                onClick={() => {
                  setActiveCategory(category.id);
                  setExpandedAll(null);
                }}
                className={`relative inline-flex min-h-[44px] items-center rounded-full border px-4 py-2 text-[13.5px] font-bold transition-colors ${
                  isActive
                    ? 'border-[#0084FF] text-white'
                    : 'border-[#DCE8F8] bg-white text-[#16357A] hover:border-[#0084FF] hover:bg-[#F2F7FF]'
                }`}
              >
                <span className="relative z-10">{category.label}</span>
              </motion.button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-between px-1 text-sm font-semibold text-[#0084FF]">
        <span className="inline-flex items-center gap-1.5">
          <CheckCircle2 size={16} className="text-[#F2F7FF]" aria-hidden="true" />
          {filteredFaqs.length} câu hỏi
        </span>
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            className="min-h-[44px] px-2 font-bold text-[#0084FF] underline"
          >
            Xóa tìm kiếm
          </button>
        )}
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={`${activeCategory}-${filteredFaqs.length}`}
          initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={prefersReducedMotion ? undefined : { opacity: 0, y: -4 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        >
          {filteredFaqs.length > 0 ? (
            <AnimatedFaqAccordion
              items={filteredFaqs}
              defaultOpenIndex={0}
              expandedAll={expandedAll}
            />
          ) : (
            <div className="rounded-2xl border border-dashed border-[#0084FF] bg-[#F2F7FF] p-8 text-center">
              <p className="m-0 text-base font-bold text-[#16357A]">
                Không tìm thấy câu hỏi khớp với “{query}”
              </p>
              <p className="mt-2 text-sm text-[#0084FF]">
                Bạn có thể nhắn trực tiếp hoặc để lại số điện thoại để Minh Nhật gọi lại tư vấn.
              </p>
            </div>
          )}
        </motion.div>
      </AnimatePresence>

      <aside className={styles.assistance} data-reveal="">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#F2F7FF]">
            <Sparkles size={14} aria-hidden="true" />
            Hỏi Minh Nhật
          </span>
          <h2 className="mt-1 text-xl font-bold text-white">
            Bạn còn điều gì muốn hỏi?
          </h2>
          <p className="mt-1 text-sm text-[#F2F7FF]">
            Gọi hoặc để lại số điện thoại, Minh Nhật sẽ liên hệ tư vấn chi tiết.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/contact#tu-van"
            className="group inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#F2F7FF] px-5 py-2.5 text-sm font-semibold text-[#16357A] transition duration-200 hover:-translate-y-0.5 hover:bg-[#F2F7FF]"
          >
            <span>Gửi câu hỏi</span>
            <ArrowRight size={16} className="transition-transform duration-200 group-hover:translate-x-1" aria-hidden="true" />
          </Link>
          <a
            href={siteContent.phoneHref}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#F2F7FF]/60 bg-white/10 px-5 py-2.5 text-sm font-semibold text-white transition duration-200 hover:-translate-y-0.5 hover:bg-white/20"
          >
            <PhoneCall size={16} aria-hidden="true" />
            <span>{siteContent.phoneDisplay}</span>
          </a>
        </div>
      </aside>
    </div>
  );
}
