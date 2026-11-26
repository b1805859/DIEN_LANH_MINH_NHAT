import Image from 'next/image';
import { getWebsiteContent } from '@/lib/content/website-content';
import { NewsCatalog } from '@/components/blog/news-catalog';
import { buildMetadata } from '@/lib/seo/metadata';
import styles from './blog-hero.module.css';

export const metadata = buildMetadata({
  title: 'Tin tức & Kiến thức điện lạnh',
  description: 'Kiến thức máy lạnh, máy giặt, tủ lạnh và điện nước dành cho gia đình tại Cần Thơ.',
  path: '/blog',
});
export default async function BlogPage() {
  const { posts, categories } = await getWebsiteContent();
  return (
    <main className={styles.page}>
      <section className={styles.hero} aria-labelledby="news-heading">
        <Image
          src="/images/redesign/blog-home-appliances.webp"
          alt=""
          quality={95}
          fill
          priority
          sizes="(max-width: 680px) 900px, (max-width: 1023px) 1000px, 1086px"
        />
        <div className={styles.shade} />
        <div className={styles.copy}>
          <h1 id="news-heading">
            Kiến thức
            <br />
            <em>điện lạnh</em>
          </h1>
          <p>Cách dùng, vệ sinh và nhận biết lỗi máy lạnh, máy giặt, tủ lạnh.</p>
          <span className={styles.underline} />
        </div>
        <svg
          className={styles.wave}
          viewBox="0 0 700 110"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="news-wave" x1="0" y1="0" x2="1" y2="0">
              <stop stopColor="#ff8a00" />
              <stop offset="1" stopColor="#d00088" />
            </linearGradient>
          </defs>
          <path d="M0 110 Q370 110 700 0 V110Z" fill="url(#news-wave)" />
          <path d="M120 110 Q450 102 700 25 V110Z" fill="#d00088" opacity=".22" />
        </svg>
      </section>
      <NewsCatalog posts={posts} categories={categories} />
    </main>
  );
}
