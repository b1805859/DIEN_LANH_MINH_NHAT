'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Flame,
  Grid2X2,
  Refrigerator,
  Search,
  Settings,
  Snowflake,
  Star,
  WashingMachine,
  X,
} from 'lucide-react';
import { useMotionBudget } from '@/components/ui/use-motion-budget';
import type { WebsiteCategory, WebsitePost } from '@/lib/content/website-content';
import styles from './news-catalog.module.css';

const sentenceCase = (text: string) => text.charAt(0).toLocaleUpperCase('vi') + text.slice(1).toLocaleLowerCase('vi');

const categoryIcons = {
  'may-lanh': Snowflake,
  'may-giat': WashingMachine,
  'tu-lanh': Refrigerator,
  'tiet-kiem-dien': Settings,
};
const pageSize = 4;
const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();

export function NewsCatalog({
  posts,
  categories,
}: {
  posts: WebsitePost[];
  categories: readonly WebsiteCategory[];
}) {
  const prefersReducedMotion = useMotionBudget() === 'reduced';
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  // Give the energy-saving guide the lead position without replacing editorial content.
  const preferredSlugs = [
    'meo-tiet-kiem-dien-khi-su-dung-may-lanh',
    'bao-lau-nen-ve-sinh-may-lanh-mot-lan',
    'khi-nao-can-ve-sinh-may-giat',
    'cac-loi-thuong-gap-o-tu-lanh',
  ];
  const preferred = preferredSlugs.flatMap(
    (slug) => posts.find((post) => post.slug === slug) ?? [],
  );
  const ordered = [...preferred, ...posts.filter((post) => !preferredSlugs.includes(post.slug))];
  const search = normalize(query.trim());
  const filtered = ordered.filter(
    (post) =>
      (category === 'all' || post.category === category) &&
      normalize(`${post.title} ${post.excerpt}`).includes(search),
  );
  const pageCount = Math.ceil(filtered.length / pageSize);
  const visible = filtered.slice((page - 1) * pageSize, page * pageSize);
  const [featured, ...remaining] = visible;
  const highlights = [
    ...posts.filter((post) => !visible.some((item) => item.slug === post.slug)),
    ...posts.filter(
      (post) => post.slug !== featured?.slug && visible.some((item) => item.slug === post.slug),
    ),
  ].slice(0, 3);
  const categoryName = (post: WebsitePost) =>
    sentenceCase(categories.find((item) => item.slug === post.category)?.name || 'Kiến thức điện lạnh');
  const reset = () => {
    setCategory('all');
    setQuery('');
    setPage(1);
  };
  const changePage = (next: number) => {
    setPage(next);
    document
      .getElementById('news-results')
      ?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  };
  const photo = (post: WebsitePost, large = false) => (
    <div className={large ? styles.leadPhoto : styles.thumbnail}>
      <Image
        src={post.image}
        quality={95}
        alt={post.imageAlt || post.title}
        fill
        sizes={large
          ? '(max-width: 680px) calc(100vw - 24px), (max-width: 1000px) 60vw, (min-width: 1920px) 660px, (min-width: 1536px) 600px, 550px'
          : '(max-width: 680px) max(112px, 34vw), (max-width: 1000px) 16vw, 140px'}
      />
      {large && (
        <span className={styles.badge}>
          <Star size={15} fill="currentColor" aria-hidden="true" /> Bài viết nổi bật
        </span>
      )}
    </div>
  );

  return (
    <div className={styles.catalog}>
      <div className={styles.toolbar} data-reveal="">
        <label className={styles.search}>
          <Search size={21} aria-hidden="true" />
          <span className="sr-only">Tìm kiếm bài viết</span>
          <input
            type="search"
            placeholder="Tìm kiếm bài viết..."
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
          />
        </label>
        <div className={styles.filters} role="group" aria-label="Lọc danh mục bài viết">
          <motion.button
            type="button"
            whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
            aria-pressed={category === 'all'}
            onClick={() => {
              setCategory('all');
              setPage(1);
            }}
          >
            <Grid2X2 aria-hidden="true" />
            Tất cả
          </motion.button>
          {categories.map((item) => {
            const Icon = categoryIcons[item.slug as keyof typeof categoryIcons] || BookOpen;
            return (
              <motion.button
                type="button"
                key={item.slug}
                whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
                aria-pressed={category === item.slug}
                onClick={() => {
                  setCategory(item.slug);
                  setPage(1);
                }}
              >
                <Icon aria-hidden="true" />
                {sentenceCase(item.name)}
              </motion.button>
            );
          })}
        </div>
      </div>
      <p className="sr-only" role="status">
        {filtered.length} bài viết. Trang {pageCount ? page : 0} trên {pageCount}.
      </p>
      <div id="news-results" className={styles.results}>
        {featured ? (
          <>
            <motion.article
              key={`lead-${category}-${page}-${featured.slug}`}
              initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className={styles.lead}
            >
              <Link href={`/blog/${featured.slug}`} className={styles.leadLink}>
                {photo(featured, true)}
                <div className={styles.leadCopy}>
                  <h2>{featured.title}</h2>
                  <p>{featured.excerpt}</p>
                  <div className={styles.leadFooter}>
                    <span className={styles.meta}>
                      <BookOpen size={16} aria-hidden="true" />
                      {categoryName(featured)}
                    </span>
                    <span className={styles.read}>
                      Đọc chi tiết <ArrowRight size={18} aria-hidden="true" />
                    </span>
                  </div>
                </div>
              </Link>
            </motion.article>
            <section className={styles.articleList} aria-label="Bài viết mới">
              <AnimatePresence mode="popLayout" initial={false}>
                {remaining.map((post, idx) => (
                  <motion.article
                    key={`${category}-${page}-${post.slug}`}
                    initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
                    transition={{
                      duration: 0.24,
                      delay: idx * 0.05,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                  >
                    <Link href={`/blog/${post.slug}`} className={styles.row}>
                      {photo(post)}
                      <div>
                        <h2>{post.title}</h2>
                        <span className={styles.meta}>
                          <BookOpen size={15} aria-hidden="true" />
                          {categoryName(post)}
                        </span>
                      </div>
                    </Link>
                  </motion.article>
                ))}
              </AnimatePresence>
              {page < pageCount && (
                <motion.button
                  type="button"
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                  className={styles.more}
                  onClick={() => changePage(page + 1)}
                >
                  Xem thêm bài viết <ArrowRight size={19} aria-hidden="true" />
                </motion.button>
              )}
            </section>
          </>
        ) : (
          <motion.div
            key="news-empty"
            initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className={styles.empty}
          >
            <Search size={32} aria-hidden="true" />
            <h2>Chưa tìm thấy bài viết</h2>
            <p>Thử từ khóa khác hoặc chọn danh mục khác.</p>
            <motion.button
              type="button"
              whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
              onClick={reset}
            >
              <X size={17} aria-hidden="true" />
              Xóa bộ lọc
            </motion.button>
          </motion.div>
        )}
        {highlights.length > 0 && (
          <aside className={styles.highlights} aria-labelledby="news-highlights-heading" data-reveal="right">
            <h2 id="news-highlights-heading">
              <Flame size={26} fill="#ff8a12" color="#ff8a12" aria-hidden="true" />
              Bài viết nổi bật
            </h2>
            {highlights.map((post) => (
              <Link key={post.slug} href={`/blog/${post.slug}`} className={styles.highlight}>
                {photo(post)}
                <h3>{post.title}</h3>
              </Link>
            ))}
          </aside>
        )}
      </div>
      {pageCount > 1 && (
        <nav className={styles.pagination} aria-label="Phân trang bài viết" data-reveal="">
          <motion.button
            type="button"
            whileTap={prefersReducedMotion || page === 1 ? undefined : { scale: 0.93 }}
            aria-label="Trang trước"
            disabled={page === 1}
            onClick={() => changePage(page - 1)}
          >
            <ChevronLeft size={20} />
          </motion.button>
          {Array.from({ length: pageCount }, (_, index) => index + 1)
            .filter(
              (number) => number === 1 || number === pageCount || Math.abs(number - page) <= 1,
            )
            .map((number, index, numbers) => (
              <span key={number}>
                {index > 0 && number - numbers[index - 1] > 1 && (
                  <span className={styles.ellipsis}>…</span>
                )}
                <motion.button
                  type="button"
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.93 }}
                  aria-label={`Trang ${number}`}
                  aria-current={page === number ? 'page' : undefined}
                  onClick={() => changePage(number)}
                >
                  {number}
                </motion.button>
              </span>
            ))}
          <motion.button
            type="button"
            whileTap={prefersReducedMotion || page === pageCount ? undefined : { scale: 0.93 }}
            aria-label="Trang sau"
            disabled={page === pageCount}
            onClick={() => changePage(page + 1)}
          >
            <ChevronRight size={20} />
          </motion.button>
        </nav>
      )}
    </div>
  );
}
