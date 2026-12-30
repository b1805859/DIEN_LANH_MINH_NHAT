'use client';

import Link from 'next/link';
import { useEffect, useId, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  Check,
  HelpCircle,
  MapPin,
  MessageCircleMore,
  Minus,
  Phone,
  Plus,
  ShieldCheck,
} from 'lucide-react';
import { useConsultationModal } from '@/components/forms/consultation-modal';
import { useMotionBudget } from '@/components/ui/use-motion-budget';
import { siteContent } from '@/lib/content/site-content';
import styles from './home-faq-spotlight.module.css';

export type HomeFaqEntry = {
  question: string;
  answer: string;
};

const CORE_HOME_FAQS: HomeFaqEntry[] = [
  {
    question: 'Thợ có kiểm tra và báo giá trước khi sửa không?',
    answer:
      'Có. Kỹ thuật viên đo kiểm tình trạng thực tế tại nhà, giải thích rõ nguyên nhân và trao đổi phương án, chi phí trước. Chỉ thực hiện khi bạn đồng ý.',
  },
  {
    question: 'Bao lâu nên vệ sinh máy lạnh định kỳ?',
    answer:
      'Gia đình nên vệ sinh máy lạnh mỗi 3 đến 6 tháng tùy tần suất sử dụng; văn phòng hoặc quán kinh doanh nhiều bụi nên làm mỗi 2 đến 3 tháng để máy mát sâu và bền hơn.',
  },
  {
    question: 'Minh Nhật phục vụ khu vực nào tại Cần Thơ?',
    answer:
      'Minh Nhật nhận sửa tại nhà ở Ninh Kiều, Cái Răng, Bình Thủy, Ô Môn và hỗ trợ tư vấn, sắp xếp tuyến cho Thốt Nốt, Phong Điền, Cờ Đỏ, Vĩnh Thạnh.',
  },
  {
    question: 'Chính sách bảo hành sau sửa chữa ra sao?',
    answer:
      'Trước khi sửa, kỹ thuật viên sẽ trao đổi rõ hạng mục được bảo hành, thời hạn và điều kiện áp dụng. Thông tin công việc được ghi nhận để hỗ trợ kịp thời khi bạn cần.',
  },
  {
    question: 'Thứ 7, Chủ nhật có hỗ trợ tư vấn và sửa tại nhà không?',
    answer:
      'Có. Điện Lạnh Minh Nhật hỗ trợ từ Thứ 2 đến Chủ nhật. Bạn có thể gọi điện, nhắn Zalo hoặc gửi yêu cầu tư vấn trên web để được hỗ trợ thuận tiện nhất.',
  },
];

const COMMITMENTS = [
  {
    title: 'Báo phương án trước khi làm',
    body: 'Kiểm tra đúng lỗi, rõ chi phí — bạn đồng ý mới sửa.',
  },
  {
    title: 'Sạch sẽ & an toàn điện',
    body: 'Có bạt hứng vệ sinh, test ổn định trước bàn giao.',
  },
  {
    title: 'Bảo hành rõ ràng',
    body: 'Xác nhận hạng mục & điều kiện hỗ trợ sau sửa.',
  },
] as const;

function detectFaqTopic(text: string): string | null {
  const q = text.toLowerCase();
  if (/báo giá|chi phí|phí kiểm tra|trước khi sửa/.test(q)) return 'pricing';
  if (/vệ sinh|bao lâu|định kỳ/.test(q)) return 'cleaning';
  if (/ở đâu|khu vực|quận|huyện|cần thơ|ninh kiều/.test(q)) return 'location';
  if (/bảo hành|hỗ trợ sau/.test(q)) return 'warranty';
  if (/thứ 7|chủ nhật|cuối tuần|giờ làm|ngoài giờ/.test(q)) return 'hours';
  return null;
}

function normalizeQuestion(text: string) {
  return text.toLowerCase().replace(/[^a-z0-9\u00c0-\u1ef9]+/g, ' ').trim();
}

function buildFaqItems(cmsFaqs: readonly HomeFaqEntry[]): HomeFaqEntry[] {
  const merged: HomeFaqEntry[] = [];
  const seenQuestions = new Set<string>();
  const seenTopics = new Set<string>();

  const pushUnique = (item: HomeFaqEntry, checkTopic: boolean) => {
    const key = normalizeQuestion(item.question);
    if (!key || seenQuestions.has(key)) return;
    const topic = detectFaqTopic(item.question);
    if (checkTopic && topic && seenTopics.has(topic)) return;
    seenQuestions.add(key);
    if (topic) seenTopics.add(topic);
    merged.push(item);
  };

  for (const item of cmsFaqs) {
    if (item.question.trim() && item.answer.trim()) {
      pushUnique(item, false);
    }
    if (merged.length >= 5) return merged;
  }

  for (const fallback of CORE_HOME_FAQS) {
    pushUnique(fallback, true);
    if (merged.length >= 5) break;
  }

  return merged;
}

export function HomeFaqSpotlight({ faqs }: { faqs: readonly HomeFaqEntry[] }) {
  const prefersReducedMotion = useMotionBudget() === 'reduced';
  const { openModal } = useConsultationModal();
  const baseId = useId();
  const items = buildFaqItems(faqs);
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 680px)').matches) {
      setOpenIndex(null);
    }
  }, []);

  return (
    <section
      id="hoi-dap"
      className={styles.band}
      aria-labelledby={`${baseId}-heading`}
    >
      <div className={styles.container}>
        <div className={styles.grid}>
          <div className={styles.faqCard} data-reveal="left">
            <div className={styles.faqBody}>
              <div className={styles.topRow}>
                <span className={styles.eyebrow}>
                  <HelpCircle size={14} strokeWidth={2.3} aria-hidden="true" />
                  <span>Câu hỏi thường gặp</span>
                </span>
                <span className={styles.countPill}>{items.length} câu hỏi phổ biến</span>
              </div>

              <h2 id={`${baseId}-heading`} className={styles.heading}>
                Giải đáp nhanh từ Minh Nhật
              </h2>
              <span className={`${styles.accentBar} grow-on-reveal`} aria-hidden="true" />

              <div className={styles.list}>
                {items.map((faq, idx) => {
                  const isOpen = openIndex === idx;
                  const triggerId = `${baseId}-q-${idx}`;
                  const panelId = `${baseId}-a-${idx}`;
                  return (
                    <div
                      key={faq.question}
                      className={styles.row}
                      data-open={isOpen}
                    >
                      <button
                        type="button"
                        id={triggerId}
                        aria-expanded={isOpen}
                        aria-controls={panelId}
                        className={styles.trigger}
                        onClick={() => setOpenIndex((prev) => (prev === idx ? null : idx))}
                      >
                        <span>{faq.question}</span>
                        <span className={styles.toggleIcon} aria-hidden="true">
                          {isOpen ? (
                            <Minus size={15} strokeWidth={2.5} />
                          ) : (
                            <Plus size={15} strokeWidth={2.4} />
                          )}
                        </span>
                      </button>

                      <AnimatePresence initial={false}>
                        {isOpen && (
                          <motion.div
                            id={panelId}
                            role="region"
                            aria-labelledby={triggerId}
                            initial={prefersReducedMotion ? false : { height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={prefersReducedMotion ? undefined : { height: 0, opacity: 0 }}
                            transition={{
                              duration: prefersReducedMotion ? 0.08 : 0.22,
                              ease: [0.22, 1, 0.36, 1],
                            }}
                            className={styles.answerWrap}
                          >
                            <p className={styles.answer}>{faq.answer}</p>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className={styles.faqFooter}>
              <span className={styles.footerHint}>
                Còn thắc mắc về máy lạnh, máy giặt, tủ lạnh?
              </span>
              <Link href="/faq" className={styles.footerLink}>
                <span>Xem trang Hỏi đáp</span>
                <ArrowRight size={14} strokeWidth={2.4} aria-hidden="true" />
              </Link>
            </div>
          </div>

          <aside
            className={styles.spotlight}
            aria-label="Cam kết làm việc minh bạch"
            data-reveal="right"
            style={{ '--d': '0.08s' } as React.CSSProperties}
          >
            <div className={styles.spotTop}>
              <span className={styles.spotBadge}>
                <ShieldCheck size={14} strokeWidth={2.2} aria-hidden="true" />
                <span>Cam kết làm việc minh bạch</span>
              </span>
              <h3 className={styles.spotTitle}>An tâm gọi thợ tại Cần Thơ</h3>

              <ul className={styles.glassList}>
                {COMMITMENTS.map((item) => (
                  <li key={item.title} className={styles.glassItem}>
                    <span className={styles.spotCheck} aria-hidden="true">
                      <Check size={13} strokeWidth={2.8} />
                    </span>
                    <div className={styles.glassCopy}>
                      <span className={styles.glassTitle}>{item.title}</span>
                      <p className={styles.glassDesc}>{item.body}</p>
                    </div>
                  </li>
                ))}
              </ul>

              <div className={styles.coveragePill}>
                <MapPin size={15} strokeWidth={2.2} aria-hidden="true" />
                <span>Phục vụ tận nơi Ninh Kiều · Cái Răng · Bình Thủy · Ô Môn &amp; lân cận</span>
              </div>
            </div>

            <div className={styles.spotActions}>
              <p className={styles.liveRow}>
                <span className={styles.liveDot} aria-hidden="true" />
                <span>
                  Tiếp nhận T2 – CN · {siteContent.workHours}
                </span>
              </p>

              <a
                href={siteContent.phoneHref}
                className={styles.spotPhoneBtn}
                aria-label={`Gọi tư vấn ${siteContent.phoneDisplay}`}
              >
                <Phone size={16} strokeWidth={2.2} aria-hidden="true" />
                <span>Gọi tư vấn: {siteContent.phoneDisplay}</span>
              </a>

              <button
                type="button"
                className={styles.spotTextBtn}
                onClick={() => openModal()}
              >
                <MessageCircleMore size={15} strokeWidth={2.1} aria-hidden="true" />
                <span>Hoặc nhắn mô tả lỗi để kỹ thuật báo trước</span>
                <ArrowRight size={14} strokeWidth={2.3} aria-hidden="true" />
              </button>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
