'use client';
import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import { useMotionBudget } from '@/components/ui/use-motion-budget';
import { ArrowRight, BookOpen } from 'lucide-react';
import { TactileCard } from '@/components/ui/tactile-card';
import type { WebsiteCategory, WebsitePost } from '@/lib/content/website-content';
import { coverSize } from '@/lib/image-sizes';
export function Showcase({
  initialCategory = 'all',
  posts = [],
  categories = [],
}: {
  initialCategory?: string;
  posts?: WebsitePost[];
  categories?: readonly WebsiteCategory[];
}) {
  const [category, setCategory] = useState(initialCategory);
  const prefersReducedMotion = useMotionBudget() === 'reduced';
  const filtered = posts.filter((p) => category === 'all' || p.category === category);
  return (
    <div className="mn-showcase">
      <div className="mn-filters" aria-label="Lọc danh mục">
        <motion.button
          tabIndex={0}
          type="button"
          whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
          aria-pressed={category === 'all'}
          className="min-h-[44px]"
          onClick={() => setCategory('all')}
        >
          Tất cả
        </motion.button>
        {categories.map((c) => (
          <motion.button
            tabIndex={0}
            type="button"
            whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
            key={c.slug}
            aria-pressed={category === c.slug}
            className="min-h-[44px]"
            onClick={() => setCategory(c.slug)}
          >
            {c.name}
          </motion.button>
        ))}
      </div>
      <div>
        <div className="mn-project-grid">
          <AnimatePresence mode="popLayout">
            {filtered.map((item, index) => (
              <motion.div
                key={item.slug}
                layout={!prefersReducedMotion}
                initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.96 }}
                transition={{ duration: 0.22, delay: (index % 4) * 0.04, ease: [0.22, 1, 0.36, 1] }}
              >
                <TactileCard className="h-full rounded-[14px]">
                  <Link
                    href={`/blog/${item.slug}`}
                    className="mn-project-card h-full"
                  >
                    <div className="mn-card-photo">
                      <Image
                        quality={95}
                        loading={index < 4 ? 'eager' : 'lazy'}
                        src={item.image}
                        alt={`${item.title} – ảnh minh họa`}
                        fill
                        sizes={`(max-width: 900px) ${coverSize(item.image, '96px', '160px')}, (max-width: 1000px) 50vw, min(26vw, 384px)`}
                      />
                    </div>
                    <div className="mn-project-copy">
                      <h3>{item.title}</h3>
                      <p>{item.excerpt}</p>
                      <div>
                        <span>
                          <BookOpen size={14} aria-hidden="true" />
                          Kiến thức điện lạnh
                        </span>
                        <ArrowRight size={19} />
                      </div>
                    </div>
                  </Link>
                </TactileCard>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
        {filtered.length === 0 && (
          <p className="mn-empty">
            Chưa có nội dung trong danh mục này. Vui lòng chọn danh mục khác.
          </p>
        )}
      </div>
    </div>
  );
}
