'use client';

import Image from 'next/image';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AirVent,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Droplet,
  Headphones,
  Refrigerator,
  ShieldCheck,
  Snowflake,
  Sparkles,
  Tag,
  Users,
  WashingMachine,
  Wrench,
} from 'lucide-react';
import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ComponentType,
} from 'react';
import { observeHeroEntrance } from '@/components/home-ice-blue/hero-entrance';
import { HeroWords } from '@/components/home-ice-blue/hero-words';
import u216Styles from '@/components/home-ice-blue/staggered-hero.module.css';
import { StaggeredServiceCards } from '@/components/home-ice-blue/staggered-service-cards';
import type { WebsiteService } from '@/lib/content/website-content';
import { siteContent } from '@/lib/content/site-content';
import {
  AcUnitIcon,
  CrossedToolsIcon,
  FridgeIcon,
  HeroAwardIcon,
  HeroBoltIcon,
  HeroShieldIcon,
  PlumbingIcon,
  SolidPhoneIcon,
  StepHeadsetIcon,
  StepSearchIcon,
  StepShieldIcon,
  WasherIcon,
  WaterDispenserIcon,
  WaterHeaterIcon,
} from './appliance-icons';
import styles from './home-mockup.module.css';
import { useConsultationModal } from '@/components/forms/consultation-modal';
import { useMotionBudget } from '@/components/ui/use-motion-budget';
import { HomeThreeScene } from '@/components/home-3d/home-three-scene';
import { AboutFactsSection, AboutWorkSection } from '@/components/about/about-sections';
import { AboutFamilyHero } from '@/components/redesign/about-family-hero';
import { HomeBrandMarquee } from './home-brand-marquee';
import { MockupRevealHeading } from './mockup-reveal-heading';

// Leave detail for downsampling the cropped photo. At 2x, 960 CSS px uses the full 1920px source.
const aboutPhotoSizes = '(max-width: 900px) min(calc(145vw - 46px), 960px), min(75vw, 960px)';

type EquipmentOption = {
  id: string;
  labelLines: [string] | [string, string];
  Icon: typeof AcUnitIcon;
  primarySlug: string;
  relatedSlugs: string[];
  actionLabel: string;
  symptoms: string[];
};

const EQUIPMENT_OPTIONS: EquipmentOption[] = [
  {
    id: 'may-lanh',
    labelLines: ['Máy lạnh'],
    Icon: AcUnitIcon,
    primarySlug: 'sua-may-lanh',
    relatedSlugs: ['sua-may-lanh', 've-sinh-may-lanh', 'lap-dat-may-lanh'],
    actionLabel: 'Xem dịch vụ Máy lạnh',
    symptoms: ['Máy lạnh không mát / yếu lạnh', 'Chảy nước dàn lạnh', 'Kêu to, báo lỗi chớp đèn'],
  },
  {
    id: 'may-giat',
    labelLines: ['Máy giặt'],
    Icon: WasherIcon,
    primarySlug: 'sua-may-giat',
    relatedSlugs: ['sua-may-giat'],
    actionLabel: 'Xem dịch vụ Máy giặt',
    symptoms: ['Không vắt / không xả nước', 'Rung lắc mạnh khi vắt', 'Máy báo lỗi bo mạch'],
  },
  {
    id: 'tu-lanh',
    labelLines: ['Tủ lạnh'],
    Icon: FridgeIcon,
    primarySlug: 'sua-tu-lanh',
    relatedSlugs: ['sua-tu-lanh'],
    actionLabel: 'Xem dịch vụ Tủ lạnh',
    symptoms: ['Ngăn mát không lạnh', 'Đóng tuyết dày / rò nước', 'Block chạy liên tục không ngắt'],
  },
  {
    id: 'dien-nuoc',
    labelLines: ['Điện nước'],
    Icon: PlumbingIcon,
    primarySlug: 'sua-dien-nuoc',
    relatedSlugs: ['sua-dien-nuoc'],
    actionLabel: 'Xem dịch vụ Điện nước',
    symptoms: ['Rò rỉ ống nước âm tường', 'Chập CB / mất điện cục bộ', 'Thay vòi, bồn rửa, máy bơm'],
  },
  {
    id: 'may-nuoc-uong',
    labelLines: ['Máy nước uống', 'nóng lạnh'],
    Icon: WaterDispenserIcon,
    primarySlug: 'sua-lap-may-nuoc-uong-nong-lanh',
    relatedSlugs: [],
    actionLabel: 'Sửa, lắp máy nước uống nóng lạnh',
    symptoms: ['Nước không nóng / không lạnh', 'Rò rỉ nước dưới đáy máy', 'Vệ sinh khử khuẩn bình chứa'],
  },
  {
    id: 'may-nuoc-nong',
    labelLines: ['Máy nước nóng'],
    Icon: WaterHeaterIcon,
    primarySlug: 'sua-lap-may-nuoc-nong-lanh-tam',
    relatedSlugs: [],
    actionLabel: 'Sửa, lắp máy nước nóng tắm',
    symptoms: ['Nước không nóng / yếu nhiệt', 'Nhảy chống giật ELCB', 'Lắp đặt máy mới an toàn'],
  },
];

const HOME_FEATURED_SERVICES_LIMIT = 6;

type ServiceIconComponent = ComponentType<{
  className?: string;
  size?: number;
  strokeWidth?: number;
}>;

const SERVICE_SLUG_ICONS: Record<string, ServiceIconComponent> = {
  'sua-may-lanh': AirVent,
  've-sinh-may-lanh': Sparkles,
  'lap-dat-may-lanh': Wrench,
  'thao-di-doi-may-lanh': Wrench,
  'sua-may-giat': WashingMachine,
  've-sinh-may-giat': Sparkles,
  'sua-tu-lanh': Refrigerator,
  'sua-dien-nuoc': Droplet,
  'sua-lap-may-nuoc-uong-nong-lanh': Droplet,
  'sua-lap-may-nuoc-nong-lanh-tam': ShieldCheck,
};

const SERVICE_KEY_ICONS: Record<string, ServiceIconComponent> = {
  snowflake: Snowflake,
  wind: Sparkles,
  airvent: AirVent,
  washer: WashingMachine,
  fridge: Refrigerator,
  plug: Wrench,
  droplet: Droplet,
  shield: ShieldCheck,
};

function getHomeServiceIcon(service: WebsiteService): ServiceIconComponent {
  return SERVICE_SLUG_ICONS[service.slug] ?? SERVICE_KEY_ICONS[service.icon] ?? Wrench;
}

const PROCESS_STEPS = [
  {
    number: 1,
    title: 'Tiếp nhận yêu cầu',
    descLines: ['Tư vấn, lấy thông tin', 'nhu cầu'] as const,
    detail: 'Ghi nhận model thiết bị, dấu hiệu hư hỏng và quận/huyện tại Cần Thơ để điều phối kỹ thuật viên phù hợp nhất.',
    Icon: StepHeadsetIcon,
  },
  {
    number: 2,
    title: 'Kiểm tra & chẩn đoán',
    descLines: ['Xác định tình trạng', 'thiết bị'] as const,
    detail: 'Đo kiểm thông số trực tiếp tại nhà, chỉ rõ nguyên nhân gốc rễ và báo giá minh bạch trước khi thao tác.',
    Icon: StepSearchIcon,
  },
  {
    number: 3,
    title: 'Thực hiện dịch vụ',
    descLines: ['Sửa chữa, vệ sinh', 'hoặc lắp đặt'] as const,
    detail: 'Che chắn khu vực thi công sạch sẽ, thao tác chuẩn kỹ thuật, đảm bảo an toàn điện và độ bền thiết bị.',
    Icon: CrossedToolsIcon,
  },
  {
    number: 4,
    title: 'Bàn giao & hỗ trợ',
    descLines: ['Hướng dẫn sử dụng', 'và bảo hành'] as const,
    detail: 'Cho máy chạy kiểm tra tải ổn định cùng gia chủ, bàn giao gọn gàng và kích hoạt bảo hành 3–6 tháng.',
    Icon: StepShieldIcon,
  },
];

const ABOUT_COMMITMENTS = [
  'Kiểm tra tận nơi, chỉ rõ nguyên nhân trước khi xử lý',
  'Báo giá công khai từng hạng mục, đồng ý mới tiến hành',
  'Bàn giao gọn gàng và bảo hành rõ ràng 3–6 tháng',
] as const;

const ABOUT_PILLARS = [
  {
    Icon: Users,
    title: 'Đội ngũ chuyên nghiệp',
    description: 'Kỹ thuật viên đồng phục, thao tác chuẩn xác và sạch sẽ.',
  },
  {
    Icon: ShieldCheck,
    title: 'Dịch vụ uy tín',
    description: 'Chẩn đoán đúng bệnh, chạy thử tải và bảo hành 3–6 tháng.',
  },
  {
    Icon: Tag,
    title: 'Chi phí hợp lý',
    description: 'Báo giá minh bạch ngay tại nhà trước khi thực hiện.',
  },
  {
    Icon: Headphones,
    title: 'Hỗ trợ nhanh chóng',
    description: 'Phục vụ 7:30 – 20:00 mỗi ngày khắp 8 quận, huyện Cần Thơ.',
  },
] as const;

export function HomeMockupTop({ services }: { services: WebsiteService[] }) {
  const heroRef = useRef<HTMLElement>(null);
  const { openModal } = useConsultationModal();
  const prefersReducedMotion = useMotionBudget() === 'reduced';
  const [equipmentSelection, setEquipmentSelection] = useState({ id: 'may-lanh', focusScene: false });
  const selectedEquipment = equipmentSelection.id;
  const [hasInteracted, setHasInteracted] = useState(false);
  const [activeStep, setActiveStep] = useState<number>(0);

  useLayoutEffect(() => {
    const section = heroRef.current;
    const site = section?.closest<HTMLElement>(`.${u216Styles.u216}`);
    if (section && site) return observeHeroEntrance(site, section);
  }, []);

  const activeOption =
    EQUIPMENT_OPTIONS.find((item) => item.id === selectedEquipment) || EQUIPMENT_OPTIONS[0];
  const featuredServices = services.slice(0, HOME_FEATURED_SERVICES_LIMIT);
  const currentStep = PROCESS_STEPS[activeStep] ?? PROCESS_STEPS[0];

  const handleSelectEquipment = useCallback((id: string) => {
    setEquipmentSelection({ id, focusScene: true });
    setHasInteracted(true);
  }, []);

  const handleSceneEquipment = useCallback((id: string) => {
    setEquipmentSelection({ id, focusScene: false });
    setHasInteracted(true);
  }, []);

  return (
    <div className={styles.pageWrap}>
      <div className={styles.firstScreen}>
      {/* Hero Banner with Staggered Word & Art Entrance (u216) */}
      <section
        ref={heroRef}
        data-scroll-reveal-skip
        className={styles.heroBand}
        aria-label="Tổng quan dịch vụ Điện lạnh Minh Nhật"
      >
        <div className={styles.mobileHeroIntro}>
          <p>Bạn cần dịch vụ gì?</p>
          <span>Cần Thơ</span>
        </div>
        <HomeThreeScene selection={equipmentSelection} onEquipmentChange={handleSceneEquipment} />

        <div className={`${styles.container} ${styles.heroInner}`}>
          <div className={styles.heroCopy} data-hero-copy>
            <div className={styles.eyebrowPill} data-u216="badge">
              <span className={styles.eyebrowDot} aria-hidden="true" />
              <span>Cần Thơ · Phục vụ tận nơi</span>
            </div>

            <h1 className={styles.heroTitle} aria-label="Điện lạnh Minh Nhật">
              <HeroWords text="Điện lạnh" />{' '}
              <span className={styles.heroTitleAccent}>
                <HeroWords text="Minh Nhật" start={2} />
              </span>
            </h1>
            <p className={styles.heroTagline} data-u216="description">
              <HeroWords text="Sửa chữa – Vệ sinh – Lắp đặt – Bảo trì" start={4} />
            </p>
            <p className={styles.heroDesc} data-u216="description">
              Máy lạnh, máy giặt, tủ lạnh và điện nước cho gia đình, văn phòng. Báo giá minh bạch trước khi làm.
            </p>

            <div className={styles.heroActions} data-u216="actions">
              <button
                type="button"
                className={styles.ctaPrimary}
                onClick={() => openModal()}
              >
                <span>Nhận tư vấn ngay</span>
                <ArrowRight size={16} strokeWidth={2.3} aria-hidden="true" />
              </button>
              <a
                href={siteContent.phoneHref}
                className={styles.heroPhonePill}
                aria-label={`Gọi ngay ${siteContent.phoneDisplay}`}
              >
                <span className={styles.phoneIconBadge} aria-hidden="true">
                  <SolidPhoneIcon className={styles.ctaPhoneIcon} size={15} />
                </span>
                <span>{siteContent.phoneDisplay}</span>
              </a>
            </div>

            <ul className={styles.heroPromises} data-u216="description">
              <li>
                <HeroBoltIcon className={styles.promiseIcon} />
                <span>Phản hồi nhanh</span>
              </li>
              <li>
                <HeroShieldIcon className={styles.promiseIcon} />
                <span>Thợ kinh nghiệm</span>
              </li>
              <li>
                <HeroAwardIcon className={styles.promiseIcon} />
                <span>Bảo hành rõ ràng</span>
              </li>
            </ul>
          </div>

          <div
            className={styles.heroSafeFrame}
            data-hero-safe-frame
            aria-hidden="true"
          />
          <div className={styles.heroDockSpacer} aria-hidden="true" />
        </div>
      </section>

      {/* Floating Equipment Chooser with Staggered Cards (u251) & Cursor Glow (u228) */}
      <StaggeredServiceCards
        className={styles.chooserSection}
        labelledBy="home-chooser-heading"
        animateInitiallyVisible
      >
        <div className={styles.container}>
          <div className={styles.chooserCard} data-hero-chooser>
            <div className={styles.chooserIntro}>
              <MockupRevealHeading
                id="home-chooser-heading"
                firstLine="Bạn cần hỗ trợ"
                secondLine="thiết bị nào?"
              />
              <span className={styles.chooserBar} aria-hidden="true" />
            </div>

            <div className={styles.deviceGrid}>
              {EQUIPMENT_OPTIONS.map((item, index) => {
                const Icon = item.Icon;
                const isSelected = selectedEquipment === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-u251-card
                    style={{ '--u251-delay': `${index * 45}ms` } as CSSProperties}
                    aria-pressed={isSelected}
                    className={styles.deviceTile}
                    onClick={() => handleSelectEquipment(item.id)}
                  >
                    <span className={styles.deviceIconWrap} aria-hidden="true">
                      <Icon className={styles.deviceIcon} />
                    </span>
                    <span className={styles.deviceLabel}>
                      {item.labelLines.length === 2 ? (
                        <>
                          {item.labelLines[0]}
                          <br />
                          {item.labelLines[1]}
                        </>
                      ) : (
                        item.labelLines[0]
                      )}
                    </span>
                  </button>
                );
              })}
            </div>

            <AnimatePresence mode="popLayout" initial={false}>
              <motion.div
                key={activeOption.id}
                initial={prefersReducedMotion ? false : { opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? undefined : { opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                className={styles.chooserPreviewTray}
                data-scroll-reveal-skip
              >
                <div className={styles.chooserSymptomGroup}>
                  <span className={styles.chooserPreviewEyebrow}>
                    <Sparkles size={14} aria-hidden="true" />
                    Lỗi thường gặp:
                  </span>
                  <div className={styles.chooserSymptomsList}>
                    {activeOption.symptoms.map((symptom) => (
                      <Link
                        key={symptom}
                        href={`/contact?service=${activeOption.primarySlug}&note=${encodeURIComponent(symptom)}#tu-van`}
                        className={styles.chooserSymptomChip}
                      >
                        {symptom}
                      </Link>
                    ))}
                  </div>
                </div>
                <Link
                  href={`/services/${activeOption.primarySlug}`}
                  className={styles.chooserPreviewCta}
                >
                  <span>{activeOption.actionLabel}</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </StaggeredServiceCards>
      </div>

      {/* Services Section with Word-by-Word Scroll Reveal, Staggered Cards (u251) & Cursor Glow (u228) */}
      <StaggeredServiceCards
        className={styles.servicesSection}
        labelledBy="home-services-heading"
      >
        <div id="dich-vu-trang-chu" className={styles.container}>
          <header className={styles.sectionHeaderCentered}>
            <MockupRevealHeading
              id="home-services-heading"
              firstLine="Dịch vụ"
              accent="nổi bật"
              accentClassName={styles.servicesHeadingAccent}
            />
            <span className={styles.sectionHeaderBar} aria-hidden="true" />
            <p data-scroll-description>
              Kiểm tra tận nơi tại Cần Thơ, chỉ rõ nguyên nhân và báo phương án minh bạch trước khi làm.
            </p>
          </header>

          {hasInteracted && (
            <div className={styles.filterContextBar} role="status" aria-live="polite">
              <span className={styles.filterContextText}>
                Đang chọn: <strong>{activeOption.labelLines.join(' ')}</strong>
              </span>
              <div className={styles.filterContextActions}>
                <Link
                  href={`/services/${activeOption.primarySlug}`}
                  className={styles.filterDirectLink}
                >
                  {activeOption.actionLabel}
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
                <button
                  type="button"
                  className={styles.filterResetBtn}
                  onClick={() => {
                    setEquipmentSelection({ id: 'may-lanh', focusScene: true });
                    setHasInteracted(false);
                  }}
                >
                  Mặc định
                </button>
              </div>
            </div>
          )}

          <div className={styles.servicesGrid}>
            {featuredServices.map((item, cardIndex) => {
              const isHighlighted =
                hasInteracted && activeOption.relatedSlugs.includes(item.slug);
              const ServiceIcon = getHomeServiceIcon(item);
              return (
                <Link
                  key={item.slug}
                  href={`/services/${item.slug}`}
                  data-u251-card
                  style={
                    {
                      '--u251-delay': `${(cardIndex % 3) * 60}ms`,
                    } as CSSProperties
                  }
                  className={`${styles.serviceCard} ${
                    isHighlighted ? styles.serviceCardHighlighted : ''
                  }`}
                >
                  <div className={styles.serviceMedia}>
                    <Image
                      src={item.imagery.src}
                      quality={95}
                      alt={item.imagery.alt}
                      fill
                      sizes="(max-width: 680px) calc(100vw - 24px), (max-width: 1024px) 52vw, (min-width: 1920px) 520px, (min-width: 1536px) 460px, 420px"
                      className={styles.serviceImg}
                      style={{ objectPosition: item.imagery.cardPosition }}
                    />
                  </div>
                  <div className={styles.serviceBody}>
                    <div className={styles.serviceHeaderRow}>
                      <span className={styles.serviceInlineIcon} aria-hidden="true">
                        <ServiceIcon size={17} strokeWidth={2} />
                      </span>
                      <h3 className={styles.serviceTitle}>{item.title}</h3>
                      <span className={styles.serviceArrow} aria-hidden="true">
                        <ArrowRight size={15} strokeWidth={2.2} />
                      </span>
                    </div>
                    <p className={styles.serviceDesc}>{item.description}</p>
                    <span className={styles.serviceCardAccentBar} aria-hidden="true" />
                  </div>
                </Link>
              );
            })}
          </div>
          <div className={styles.servicesMore}>
            <Link href="/services" className={styles.servicesMoreLink}>
              <span>
                {services.length > featuredServices.length
                  ? `Xem tất cả ${services.length} dịch vụ`
                  : 'Xem tất cả dịch vụ'}
              </span>
              <ArrowRight size={16} strokeWidth={2.2} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </StaggeredServiceCards>

      {/* Supported Appliance Brands Smooth Marquee (u421) */}
      <HomeBrandMarquee />

      {/* Introduction Banner & Facts */}
      <div className={styles.aboutIntroAnchor}>
        <div className={styles.aboutHeroFrame}>
          <AboutFamilyHero embedded />
        </div>
        <AboutFactsSection />
      </div>

      {/* About Section — Clean Split + Full-Width Trust Ribbon */}
      <StaggeredServiceCards
        className={styles.aboutSection}
        labelledBy="home-about-heading"
      >
        <div className={styles.container}>
          <div className={styles.aboutWrap}>
            <div className={styles.aboutGrid}>
              <div className={styles.aboutPhotoVisual} data-reveal="left">
                <div className={styles.aboutPhotoCard}>
                  <Image
                    quality={95}
                    src="/images/home-mockup/ky-thuat-vien-can-tho.webp"
                    alt="Kỹ thuật viên Điện lạnh Minh Nhật bên xe dịch vụ tại Cần Thơ"
                    width={1920}
                    height={1280}
                    sizes={aboutPhotoSizes}
                    className={styles.aboutImg}
                  />
                  <span className={styles.aboutPhotoBadge}>Đội ngũ kỹ thuật tại Cần Thơ</span>
                  <span className={styles.aboutPhotoAccentBar} aria-hidden="true" />
                </div>
              </div>

              <div className={styles.aboutCopy}>
                <p className={styles.aboutEyebrow}>Giới thiệu</p>
                <MockupRevealHeading
                  id="home-about-heading"
                  firstLine="Về Điện Lạnh Minh Nhật"
                />
                <span className={styles.aboutHeadingBar} aria-hidden="true" />
                <p className={styles.aboutDesc} data-scroll-description>
                  Minh Nhật sửa chữa, vệ sinh và lắp đặt thiết bị điện lạnh, điện nước tại Cần Thơ.
                  Thợ kiểm tra tại nhà, giải thích tình trạng máy và báo giá để bạn cân nhắc trước khi làm.
                </p>

                <ul className={styles.aboutCommitments}>
                  {ABOUT_COMMITMENTS.map((item) => (
                    <li key={item}>
                      <span className={styles.aboutCheckIcon} aria-hidden="true">
                        <Check size={13} strokeWidth={2.6} />
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>

                <Link href="#cach-lam-viec" className={styles.aboutMoreLink}>
                  <span>Xem cách Minh Nhật làm việc</span>
                  <ArrowRight
                    className={styles.aboutMoreArrow}
                    size={16}
                    strokeWidth={2.2}
                    aria-hidden="true"
                  />
                </Link>
              </div>
            </div>

            <ul className={styles.aboutPillars}>
              {ABOUT_PILLARS.map((pillar, idx) => {
                const Icon = pillar.Icon;
                return (
                  <li
                    key={pillar.title}
                    className={styles.aboutPillarCard}
                    data-u251-card
                    style={{ '--u251-delay': `${idx * 75}ms` } as CSSProperties}
                  >
                    <span className={styles.pillarIconWrap} aria-hidden="true">
                      <Icon className={styles.pillarIcon} size={21} strokeWidth={1.9} />
                    </span>
                    <div className={styles.pillarBody}>
                      <h3 className={styles.pillarTitle}>{pillar.title}</h3>
                      <p className={styles.pillarDesc}>{pillar.description}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </StaggeredServiceCards>

      {/* Service Process Section with Word Reveal & Staggered Step Pop-In */}
      <StaggeredServiceCards
        className={styles.processSection}
        labelledBy="home-process-heading"
      >
        <div className={styles.container}>
          <div className={styles.mobileProcess}>
            <p className={styles.mobileKicker}>Đồng hành cùng bạn</p>
            <h2>Quy trình phục vụ</h2>
            <ol className={styles.mobileProcessGrid}>
              {PROCESS_STEPS.map((step) => {
                const Icon = step.Icon;
                return (
                  <li key={step.number} data-reveal="up">
                    <span className={styles.mobileStepArt}>
                      <Icon size={46} />
                      <span aria-hidden="true">{step.number}</span>
                    </span>
                    <h3>{step.title}</h3>
                  </li>
                );
              })}
            </ol>
          </div>
          <div className={styles.processPanel} data-reveal="up">
            <div className={styles.processHeaderCol}>
              <MockupRevealHeading
                id="home-process-heading"
                firstLine="Quy trình"
                secondLine="phục vụ"
                className={styles.processHeading}
              />
              <span className={styles.processBar} aria-hidden="true" />
            </div>

            <div className={styles.processContentCol}>
              <div className={styles.processTrackWrap} aria-hidden="true">
                <div
                  className={styles.processTrackFill}
                  style={{ transform: `scaleX(${Math.max(0.12, (activeStep + 1) / PROCESS_STEPS.length)})` }}
                />
              </div>
              <ol className={styles.processSteps}>
                {PROCESS_STEPS.map((step, index) => {
                  const Icon = step.Icon;
                  const isStepActive = activeStep === index;
                  return (
                    <li key={step.number} style={{ display: 'contents' }}>
                      <button
                        type="button"
                        onClick={() => setActiveStep(index)}
                        onMouseEnter={() => setActiveStep(index)}
                        aria-pressed={isStepActive}
                        className={`${styles.processStep} ${styles.processStepBtn} ${isStepActive ? styles.processStepActive : ''}`}
                        data-u251-card
                        style={{ '--u251-delay': `${index * 90}ms` } as CSSProperties}
                      >
                        <div className={styles.stepCircleWrap} aria-hidden="true">
                          <Icon className={styles.stepIcon} />
                          <span className={styles.stepBadge}>{step.number}</span>
                        </div>
                        <h3 className={styles.stepTitle}>{step.title}</h3>
                        <p className={styles.stepDesc}>
                          {step.descLines[0]}
                          {' '}
                          <br />
                          {step.descLines[1]}
                        </p>
                      </button>
                      {index < PROCESS_STEPS.length - 1 && (
                        <div
                          className={`${styles.stepConnector} ${index < activeStep ? styles.stepConnectorDone : ''}`}
                          aria-hidden="true"
                        >
                          <ChevronRight size={20} strokeWidth={2.3} />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>

              <AnimatePresence mode="wait">
                <motion.div
                  key={currentStep.number}
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                  className={styles.processDetailBanner}
                >
                  <span className={styles.processDetailBadge}>Bước {currentStep.number}/4</span>
                  <p className={styles.processDetailCopy}>
                    <CheckCircle2 size={16} aria-hidden="true" />
                    <span>{currentStep.detail}</span>
                  </p>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>
      </StaggeredServiceCards>

      {/* Working Principles from /about ("Cách Minh Nhật làm việc") */}
      <AboutWorkSection />
    </div>
  );
}

export { HomePreFooterCta } from './home-pre-footer-cta';
