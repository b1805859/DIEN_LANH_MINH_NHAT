import Image from 'next/image';
import { HeroWords } from '@/components/home-ice-blue/hero-words';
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
      <section className={styles.hero} aria-labelledby="news-heading" data-u216-hero>
        <Image
          src="/images/redesign/blog-home-appliances.webp"
          alt=""
          data-u216="backdrop"
          quality={95}
          fill
          priority
          sizes="(max-width: 680px) clamp(30rem, 144vw, 45rem), (max-width: 1023px) max(54rem, 85vw), 1100px"
        />
        <div className={styles.shade} />
        <div className={styles.copy}>
          <h1 id="news-heading" aria-label="Kiến thức điện lạnh">
            <HeroWords text="Kiến thức" />
            <br />
            <em><HeroWords text="điện lạnh" start={2} /></em>
          </h1>
          <p data-u216="description">Cách dùng, vệ sinh và nhận biết lỗi máy lạnh, máy giặt, tủ lạnh.</p>
          <span className={styles.underline} data-u216="actions" />
        </div>
        <svg
          className={styles.wave}
          viewBox="0 0 700 110"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="news-wave" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#00C2FF" />
              <stop offset="100%" stopColor="#005CB8" />
            </linearGradient>
          </defs>
          <path d="M0 110 Q370 110 700 0 V110Z" fill="url(#news-wave)" opacity=".9" />
          <path d="M120 110 Q450 102 700 25 V110Z" fill="#00C2FF" opacity=".24" />
        </svg>
      </section>
      <NewsCatalog posts={posts} categories={categories} />
    </main>
  );
}
