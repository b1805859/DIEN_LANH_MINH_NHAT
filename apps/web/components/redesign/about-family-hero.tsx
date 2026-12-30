'use client';

import Image from 'next/image';
import { CalendarCheck, ShieldCheck, Snowflake, Star, UsersRound, Wrench, Zap } from 'lucide-react';
import { useMotionBudget } from '@/components/ui/use-motion-budget';
import { HeroWords } from '@/components/home-ice-blue/hero-words';
import { contentImageSizes } from '@/lib/image-sizes';
import { HeroAirflow } from './hero-airflow';
import styles from './about-family-hero.module.css';

// Allow for the 4:3 phone crop and the minimum scene height on narrow tablets.
const familyImageSizes = '(max-width: 680px) calc(132vw - 42px), (max-width: 860px) 830px, ' + contentImageSizes;
const familyImage = '/images/redesign/hero-family-service-finder-wrist-v1.webp';
const assurances = [
  { Icon: Wrench, first: 'Uy tín', second: 'chuyên nghiệp' },
  { Icon: Zap, first: 'Có mặt', second: 'nhanh chóng' },
  { Icon: ShieldCheck, first: 'Bảo hành', second: 'rõ ràng' },
];
const heroStats = [
  { Icon: UsersRound, value: '5.000+', label: 'Khách hàng tin tưởng' },
  { Icon: Star, value: '4.9/5', label: 'Đánh giá dịch vụ' },
  { Icon: CalendarCheck, value: '10+ năm', label: 'Kinh nghiệm' },
];

export function AboutFamilyHero({ embedded = false }: { embedded?: boolean } = {}) {
  const motionBudget = useMotionBudget();
  const TitleTag = embedded ? 'h2' : 'h1';

  return (
    <section
      className={`${styles.hero} ${embedded ? styles.embedded : ''}`}
      aria-labelledby="about-page-title"
      data-u216-hero={embedded ? undefined : true}
      data-reveal={embedded ? 'up' : undefined}
    >
      <div className={styles.visual}>
        <div className={styles.photo} data-u216="backdrop">
          <Image
            src={familyImage}
            quality={95}
            alt="Gia đình và kỹ thuật viên Minh Nhật trong phòng khách – ảnh minh họa"
            fill
            priority
            fetchPriority="high"
            sizes={familyImageSizes}
          />
        </div>
        <div className={styles.airflow}>
          <HeroAirflow composition="finder" budget={motionBudget} showToggle={false} compactFinder />
        </div>
        <div className={styles.technician} data-u216="backdrop" aria-hidden="true">
          <Image src={familyImage} quality={95} alt="" fill priority sizes={familyImageSizes} />
        </div>
        <div className={styles.shade} aria-hidden="true" />
      </div>
      <div className={styles.copy}>
        <span className={styles.mobileEyebrow}>Về Điện Lạnh Minh Nhật</span>
        <span className={styles.eyebrow} data-u216="badge">
          <Snowflake aria-hidden="true" /> Điện lạnh tận nơi tại Cần Thơ
        </span>
        <TitleTag id="about-page-title" className={styles.title} aria-label="Thợ điện lạnh tại nhà ở Cần Thơ">
          <HeroWords text="Thợ điện lạnh tại nhà" /><br />
          <em><HeroWords text="ở Cần Thơ" start={5} /></em>
        </TitleTag>
        <span className={styles.titleRule} aria-hidden="true" />
        <p className={styles.mobileSubtitle}>Sửa chữa · Vệ sinh · Lắp đặt</p>
        <p className={styles.description} data-u216="description">
          Minh Nhật nhận sửa máy lạnh, máy giặt, tủ lạnh và điện nước. Thợ đến kiểm tra, báo giá và chỉ làm khi bạn đồng ý.
        </p>
        <ul className={styles.assurances} aria-label="Cam kết dịch vụ" data-u216="description">
          {assurances.map(({ Icon, first, second }) => (
            <li key={first}>
              <Icon aria-hidden="true" />
              <strong>{first}<br />{second}</strong>
            </li>
          ))}
        </ul>
        <div className={styles.heroStats} aria-label="Minh Nhật qua những con số" data-u216="description">
          {heroStats.map(({ Icon, value, label }) => (
            <div key={label} className={styles.stat}>
              <Icon aria-hidden="true" />
              <div><strong>{value}</strong><span>{label}</span></div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
