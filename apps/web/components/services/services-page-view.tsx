'use client';

import { useState, useMemo, type CSSProperties } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import { useMotionBudget } from '@/components/ui/use-motion-budget';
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
  Wrench,
  Sparkles,
  CheckCircle2,
  MapPin,
} from 'lucide-react';
import { HeroWords } from '@/components/home-ice-blue/hero-words';
import { SolidPhoneIcon } from '@/components/home-mockup/appliance-icons';
import { TactileCard } from '@/components/ui/tactile-card';
import { siteContent } from '@/lib/content/site-content';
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
  { icon: Award, label: 'Linh kiện rõ nguồn gốc' },
  { icon: Coins, label: 'Chi phí minh bạch' },
  { icon: Headphones, label: 'Hỗ trợ tư vấn' },
] as const;

type ServicePresentation = {
  label: string;
  icon: typeof Settings;
  features: readonly [string, string];
};
const SERVICE_PRESENTATION: Record<string, ServicePresentation> = {
  'sua-may-lanh': { label: 'Sửa chữa', icon: Wrench, features: ['Khắc phục nhanh', 'An toàn, bền lâu'] },
  've-sinh-may-lanh': { label: 'Vệ sinh', icon: Sparkles, features: ['Làm sạch sâu', 'Tăng hiệu suất'] },
  'sua-may-giat': { label: 'Sửa chữa', icon: Settings, features: ['Xử lý triệt để', 'Tiết kiệm chi phí'] },
  'sua-tu-lanh': { label: 'Sửa chữa', icon: Wrench, features: ['Làm lạnh ổn định', 'Giữ thực phẩm tươi lâu'] },
  'sua-dien-nuoc': { label: 'Sửa chữa', icon: Wrench, features: ['Kiểm tra tận nơi', 'Xử lý an toàn'] },
};
function servicePresentation(slug: string): ServicePresentation {
  if (SERVICE_PRESENTATION[slug]) return SERVICE_PRESENTATION[slug];
  if (slug.startsWith('ve-sinh')) return { label: 'Vệ sinh', icon: Sparkles, features: ['Làm sạch thiết bị', 'Giảm mùi khó chịu'] };
  if (slug.startsWith('lap-dat')) return { label: 'Lắp đặt', icon: Wrench, features: ['Đúng kỹ thuật', 'Vận hành ổn định'] };
  if (slug.startsWith('thao-')) return { label: 'Di dời', icon: Wrench, features: ['Tháo lắp gọn gàng', 'Bảo vệ thiết bị'] };
  return { label: 'Sửa chữa', icon: Wrench, features: ['Tư vấn rõ ràng', 'Kiểm tra tận nơi'] };
}

function matchesCategory(service: WebsiteService, categoryId: CategoryId): boolean {
  if (categoryId === 'all') return true;
  if (categoryId === 'dien-nuoc') {
    return !['may-lanh', 'may-giat', 'tu-lanh'].some((group) =>
      service.slug.includes(group),
    );
  }
  return service.slug.includes(categoryId);
}

export function ServicesPageView({ services }: { services: WebsiteService[] }) {
  const [activeCategory, setActiveCategory] = useState<CategoryId>('all');
  const prefersReducedMotion = useMotionBudget() === 'reduced';

  const categoryCounts = useMemo(() => {
    const counts = {} as Record<CategoryId, number>;
    for (const category of CATEGORIES) {
      counts[category.id] = services.filter((service) =>
        matchesCategory(service, category.id),
      ).length;
    }
    return counts;
  }, [services]);

  const filteredServices = useMemo(() => {
    return services.filter((service) => matchesCategory(service, activeCategory));
  }, [activeCategory, services]);

  const categoryTitle = activeCategory === 'all' ? 'Tất cả dịch vụ'
    : activeCategory === 'dien-nuoc' ? 'Điện nước & thiết bị khác'
    : CATEGORIES.find((category) => category.id === activeCategory)?.label;
  const firstRow = filteredServices.slice(0, 4);
  const restServices = filteredServices.slice(4);

  const renderCard = (service: WebsiteService, index: number) => {
    const presentation = servicePresentation(service.slug);
    const ServiceKindIcon = presentation.icon;
    return (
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
            <span className={styles.cardTag}><ServiceKindIcon size={16} aria-hidden="true" />{presentation.label}</span>
            <Image
              src={service.imagery.src}
              quality={95}
              alt={service.imagery.alt}
              style={{ objectPosition: service.imagery.cardPosition }}
              fill
              sizes="(max-width: 1023px) 50vw, min(26vw, 384px)"
              className={styles.cardImg}
              priority={index < 4}
              loading={index < 4 ? undefined : 'eager'}
            />
          </div>
          <div className={styles.cardCaption}>
            <h2 className={styles.cardTitle}>{service.title}</h2>
            <ul className={styles.cardFeatures} aria-label="Lợi ích dịch vụ">
              {presentation.features.map((feature) => <li key={feature}><CheckCircle2 size={14} aria-hidden="true" /><span>{feature}</span></li>)}
            </ul>
            <div className={styles.cardFooter}>
              <span className={styles.cardLinkLabel}>Xem chi tiết dịch vụ</span>
              <span className={styles.mobileCardLinkLabel}>Xem chi tiết</span>
              <span className={styles.cardArrow} aria-hidden="true">
                <ArrowRight className={styles.desktopArrow} size={18} strokeWidth={2.2} />
                <ChevronRight className={styles.mobileArrow} size={13} strokeWidth={2.5} />
              </span>
            </div>
          </div>
        </Link>
      </TactileCard>
    </motion.div>
    );
  };

  return (
    <div className={styles.pageRoot}>
      <div className="mn-container">
        <section className={`mn-services-catalog-hero ${styles.heroSection}`} aria-label="Giới thiệu dịch vụ" data-u216-hero>
          <svg className={styles.heroWaves} viewBox="0 0 760 330" preserveAspectRatio="none" aria-hidden="true" focusable="false">
            <path d="M0 0H760C710 131 618 204 442 248S120 295 0 330Z" fill="#ffffff" fillOpacity=".7" />
            <path d="M240 330C410 231 558 214 760 208V330Z" fill="#ffffff" fillOpacity=".35" />
          </svg>
          <div className={styles.heroHeader}>
            <p className={styles.mobileKicker}>
              <MapPin size={12} strokeWidth={2.4} aria-hidden="true" />
              <span>Cần Thơ · {siteContent.workHours}</span>
            </p>
            <div className={styles.badgePill} data-u216="badge">
              <Settings size={16} strokeWidth={2.2} className={styles.badgeIcon} aria-hidden="true" />
              <span>Dịch vụ của chúng tôi</span>
            </div>
            <h1 className={styles.heroTitle} aria-label="Dịch vụ điện lạnh chuyên nghiệp tại Cần Thơ">
              <HeroWords text="Dịch vụ điện lạnh" />{' '}
              <span className={styles.cyanHighlight}><HeroWords text="chuyên nghiệp tại Cần Thơ" start={4} /></span>
              <span className={styles.mobileHighlight}>tận nơi</span>
            </h1>
            <p className={styles.heroDescription} data-u216="description">Minh Nhật nhận <strong>sửa chữa</strong>, vệ sinh và bảo trì máy lạnh, máy giặt, tủ lạnh, điện nước tại Cần Thơ. Kiểm tra và báo giá trước khi làm.</p>
            <div className={styles.heroActions} data-u216="actions">
              <Link href="/contact#tu-van" className={styles.heroCta}><Headphones size={21} aria-hidden="true" />Nhận tư vấn ngay</Link>
              <a
                href={siteContent.phoneHref}
                className={styles.heroCall}
                aria-label={`Gọi tư vấn ${siteContent.phoneDisplay}`}
              >
                <span className={styles.heroCallIcon} aria-hidden="true">
                  <SolidPhoneIcon size={15} />
                </span>
                <span>{siteContent.phoneDisplay}</span>
              </a>
            </div>
            <ul className={styles.heroAssurances}>
              {['Kỹ thuật viên giàu kinh nghiệm', 'Có mặt nhanh tại Cần Thơ', 'Bảo hành rõ ràng'].map(text => <li key={text}><CheckCircle2 size={17} aria-hidden="true" />{text}</li>)}
            </ul>
            <p className={styles.mobileIntro}>Kiểm tra tận nhà &amp; báo giá rõ ràng trước khi làm. Bảo hành minh bạch.</p>
            <div className={styles.mobileHeroActions}>
              <Link href="/contact#tu-van" className={styles.mobileHeroPrimary}>
                <Headphones size={14} strokeWidth={2.3} aria-hidden="true" />
                <span>Nhận tư vấn</span>
              </Link>
              <a
                href={siteContent.zalo}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.mobileHeroSecondary}
              >
                Tư vấn miễn phí
              </a>
            </div>
          </div>
          <div className={styles.heroArt}>
            <Image
              src="/images/diverse/tools-flatlay.webp"
              alt="Máy lạnh, máy giặt, tủ lạnh và bộ dụng cụ sửa chữa tại nhà"
              quality={95}
              fill
              sizes="(max-width: 680px) 0px, 600px"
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
                  <span className={styles.mobilePillCount} aria-hidden="true">{categoryCounts[category.id]}</span>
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
