'use client';

import { useState, useMemo, type CSSProperties } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  LayoutGrid,
  Snowflake,
  WashingMachine,
  Refrigerator,
  Droplets,
  ShieldCheck,
  Zap,
  Award,
  Coins,
  Headphones,
  ArrowRight,
  ChevronRight,
  Settings,
} from 'lucide-react';
import { HeroWords } from '@/components/home-ice-blue/hero-words';
import { TactileCard } from '@/components/ui/tactile-card';
import type { WebsiteService } from '@/lib/content/website-content';
import styles from './services-page.module.css';

const CATEGORIES = [
  { id: 'all', label: 'Tất cả dịch vụ', shortLabel: 'Tất cả', icon: LayoutGrid },
  { id: 'may-lanh', label: 'Máy lạnh', shortLabel: 'Máy lạnh', icon: Snowflake },
  { id: 'may-giat', label: 'Máy giặt', shortLabel: 'Máy giặt', icon: WashingMachine },
  { id: 'tu-lanh', label: 'Tủ lạnh', shortLabel: 'Tủ lạnh', icon: Refrigerator },
  { id: 'dien-nuoc', label: 'Điện nước – Nóng lạnh', shortLabel: 'Điện nước', icon: Droplets },
] as const;

type CategoryId = (typeof CATEGORIES)[number]['id'];

const BENEFITS = [
  { icon: ShieldCheck, label: 'Uy tín – Chuyên nghiệp' },
  { icon: Zap, label: 'Xử lý nhanh chóng' },
  { icon: Award, label: 'Linh kiện chính hãng' },
  { icon: Coins, label: 'Chi phí minh bạch' },
  { icon: Headphones, label: 'Hỗ trợ 24/7' },
] as const;

export function ServicesPageView({ services }: { services: WebsiteService[] }) {
  const [activeCategory, setActiveCategory] = useState<CategoryId>('all');
  const prefersReducedMotion = useReducedMotion();

  const filteredServices = useMemo(() => {
    return services.filter((service) => {
      if (activeCategory === 'all') return true;
      if (activeCategory === 'dien-nuoc') {
        return !['may-lanh', 'may-giat', 'tu-lanh'].some((group) =>
          service.slug.includes(group),
        );
      }
      return service.slug.includes(activeCategory);
    });
  }, [activeCategory, services]);

  const categoryTitle = activeCategory === 'all' ? 'Tất cả dịch vụ'
    : activeCategory === 'dien-nuoc' ? 'Điện nước & thiết bị khác'
    : CATEGORIES.find((category) => category.id === activeCategory)?.label;
  const firstRow = filteredServices.slice(0, 4);
  const restServices = filteredServices.slice(4);

  const renderCard = (service: WebsiteService, index: number) => (
    <motion.div
      key={service.slug}
      layout={!prefersReducedMotion}
      initial={false}
      animate={{ opacity: 1, y: 0 }}
      exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.24, delay: (index % 4) * 0.04, ease: [0.22, 1, 0.36, 1] }}
      style={{ '--d': `${(index % 4) * 80}ms` } as CSSProperties}
    >
      <TactileCard className={styles.serviceCardWrap}>
        <Link
          href={`/services/${service.slug}`}
          className={`mn-services-catalog-card ${styles.serviceCard}`}
        >
          <div className={styles.cardMedia}>
            <Image
              src={service.imagery.src}
              alt={service.imagery.alt}
              style={{ objectPosition: service.imagery.cardPosition }}
              fill
              sizes="(max-width: 680px) calc((100vw - 44px) / 2), (max-width: 1023px) 50vw, (max-width: 2400px) 25vw, 480px"
              className={styles.cardImg}
              priority={index < 4}
            />
          </div>
          <div className={styles.cardCaption}>
            <h2 className={styles.cardTitle}>{service.title}</h2>
            <span className={styles.cardArrow} aria-hidden="true">
              <ArrowRight className={styles.desktopArrow} size={18} strokeWidth={2.2} />
              <ChevronRight className={styles.mobileArrow} size={16} strokeWidth={2.2} />
            </span>
          </div>
        </Link>
      </TactileCard>
    </motion.div>
  );

  return (
    <div className={styles.pageRoot}>
      <div className="mn-container">
        <section className={`mn-services-catalog-hero ${styles.heroSection}`} aria-label="Giới thiệu dịch vụ" data-u216-hero>
          <div className={styles.heroHeader}>
            <p className={styles.mobileKicker}>Điện Lạnh Minh Nhật · Cần Thơ</p>
            <div className={styles.badgePill} data-u216="badge">
              <Settings size={16} strokeWidth={2.2} className={styles.badgeIcon} aria-hidden="true" />
              <span>Dịch vụ của chúng tôi</span>
            </div>
            <h1 className={styles.heroTitle} aria-label="Dịch vụ điện lạnh chuyên nghiệp">
              <HeroWords text="Dịch vụ điện lạnh" />{' '}
              <span className={styles.cyanHighlight}><HeroWords text="chuyên nghiệp" start={4} /></span>
            </h1>
            <p className={styles.mobileIntro}>Bạn cần hỗ trợ thiết bị nào?</p>
          </div>
          <div className={styles.heroArt}>
            <Image
              src="/images/redesign/services-hero-ice-blue.webp"
              alt=""
              fill
              sizes="(max-width: 680px) 100vw, 480px"
              className={styles.heroImg}
              data-u216="backdrop"
              priority
            />
          </div>
        </section>

        <nav
          className={styles.filterBarWrapper}
          aria-label="Lọc danh mục dịch vụ"
          data-reveal=""
        >
          <div className={styles.filterBar} role="group" aria-label="Lọc theo thiết bị">
            {CATEGORIES.map((category) => {
              const IconComp = category.icon;
              const isActive = activeCategory === category.id;
              return (
                <motion.button
                  key={category.id}
                  type="button"
                  tabIndex={0}
                  aria-pressed={isActive}
                  aria-controls={restServices.length ? 'services-grid services-grid-more' : 'services-grid'}
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
                  onClick={() => setActiveCategory(category.id)}
                  className={`${styles.filterPill} ${isActive ? styles.filterPillActive : ''}`}
                >
                  {isActive && (
                    <motion.span
                      layoutId={prefersReducedMotion ? undefined : 'services-filter-active-bg'}
                      className={styles.filterPillBg}
                      transition={{ type: 'spring', stiffness: 440, damping: 32 }}
                      aria-hidden="true"
                    />
                  )}
                  <IconComp size={18} strokeWidth={2.2} className={styles.pillIcon} aria-hidden="true" />
                  <span className={`${styles.pillLabel} ${styles.desktopFilterLabel}`}>{category.label}</span>
                  <span className={`${styles.pillLabel} ${styles.mobileFilterLabel}`}>{category.shortLabel}</span>
                </motion.button>
              );
            })}
          </div>
        </nav>

        <div className={styles.mobileStatus} aria-live="polite" aria-atomic="true">
          <strong>{categoryTitle}</strong><span>{filteredServices.length} dịch vụ</span>
        </div>
        <section
          id="services-grid"
          aria-label="Danh sách dịch vụ"
        >
          <div className={styles.cardsGrid}>
            <AnimatePresence mode="popLayout">
              {firstRow.map((service, idx) => renderCard(service, idx))}
            </AnimatePresence>
          </div>
        </section>

        {restServices.length > 0 && (
          <section
            id="services-grid-more"
            className={styles.gridWrapperMore}
            aria-label="Danh sách dịch vụ khác"
          >
            <div className={styles.cardsGrid}>
              <AnimatePresence mode="popLayout">
                {restServices.map((service, idx) => renderCard(service, idx + 4))}
              </AnimatePresence>
            </div>
          </section>
        )}
        <section className={styles.benefitsSection} aria-label="Cam kết và lợi ích dịch vụ" data-reveal="">
          <h2 className={styles.mobileBenefitsHeading}>Cam kết khi phục vụ</h2>
          <div className={styles.benefitsBar}>
            {BENEFITS.map((item) => {
              const BenefitIcon = item.icon;
              return (
                <div key={item.label} className={styles.benefitItem}>
                  <BenefitIcon size={24} strokeWidth={2.3} className={styles.benefitIcon} aria-hidden="true" />
                  <span className={styles.benefitLabel}>{item.label}</span>
                </div>
              );
            })}
          </div>
        </section>

      </div>
    </div>
  );
}
