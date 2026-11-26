'use client';

import Image from 'next/image';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AirVent,
  ArrowRight,
  Droplet,
  Refrigerator,
  WashingMachine,
  Wrench,
  CheckCircle2,
  ChevronRight,
  MessageCircleMore,
  Snowflake,
  Sparkles,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ComponentType,
} from 'react';
import { CursorGlowGrid } from '@/components/home-ice-blue/cursor-glow-grid';
import { observeHeroEntrance } from '@/components/home-ice-blue/hero-entrance';
import { HeroWords } from '@/components/home-ice-blue/hero-words';
import u216Styles from '@/components/home-ice-blue/staggered-hero.module.css';
import { StaggeredServiceCards } from '@/components/home-ice-blue/staggered-service-cards';
import type { WebsiteService } from '@/lib/content/website-content';
import { siteContent } from '@/lib/content/site-content';
import { halfContentImageSizes } from '@/lib/image-sizes';
import {
  AboutDiamondIcon,
  AboutPriceTagIcon,
  AboutSupportIcon,
  AboutTeamIcon,
  AcUnitIcon,
  CrossedToolsIcon,
  FridgeIcon,
  HeroAwardIcon,
  HeroBoltIcon,
  HeroShieldIcon,
  PlumbingIcon,
  PreFooterChatIcon,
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
import { HomeBrandMarquee } from './home-brand-marquee';

const revealBottomInset = 48;

function MockupRevealHeading({
  id,
  firstLine,
  secondLine,
  accent,
  className,
}: {
  id?: string;
  firstLine: string;
  secondLine?: string;
  accent?: string;
  className?: string;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [scrollState, setScrollState] = useState<'in' | 'pending'>('in');

  useEffect(() => {
    const element = headingRef.current;
    if (!element || typeof IntersectionObserver !== 'function') return;

    const isBelowRevealZone = () =>
      element.getBoundingClientRect().top >= window.innerHeight - revealBottomInset;

    if (!element.getClientRects().length || !isBelowRevealZone()) {
      setScrollState('in');
      return;
    }

    setScrollState('pending');

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        if (entry.isIntersecting || entry.boundingClientRect.top < window.innerHeight) {
          setScrollState('in');
          observer.disconnect();
        }
      },
      { rootMargin: `0px 0px -${revealBottomInset}px 0px`, threshold: 0.04 },
    );

    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const firstWordCount = firstLine.trim().split(/\s+/).length;

  return (
    <h2
      ref={headingRef}
      id={id}
      className={className}
      aria-label={accent ? `${firstLine} ${accent}` : secondLine ? `${firstLine} ${secondLine}` : firstLine}
      data-scroll-copy={scrollState}
    >
      <HeroWords text={firstLine} />
      {accent && (
        <>{' '}<span className={styles.servicesHeadingAccent}><HeroWords text={accent} start={firstWordCount} /></span></>
      )}
      {secondLine ? (
        <>
          {' '}
          <br />
          <HeroWords text={secondLine} start={firstWordCount} />
        </>
      ) : null}
    </h2>
  );
}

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

type MockupServiceCard = {
  Icon: ComponentType<{ className?: string; size?: number; strokeWidth?: number }>;
  slug: string;
  title: string;
  description: string;
  alt: string;
  image: string;
  objectPosition: string;
};

const MOCKUP_SERVICES: MockupServiceCard[] = [
  {
    slug: 'sua-may-lanh',
    Icon: AirVent,
    title: 'Sửa chữa máy lạnh',
    description: 'Xử lý máy không lạnh, chảy nước dàn lạnh, kêu to hoặc chớp đèn báo lỗi bo mạch.',
    alt: 'Mở mặt nạ dàn lạnh kiểm tra bo mạch máy lạnh bằng đồng hồ đo điện',
    image: '/images/home-mockup/card-1-ac-pcb-repair.webp',
    objectPosition: 'center center',
  },
  {
    slug: 've-sinh-may-lanh',
    Icon: Sparkles,
    title: 'Vệ sinh máy lạnh',
    description: 'Xịt rửa dàn lạnh & dàn nóng sạch sâu có bạt hứng bảo vệ tường, kiểm tra áp suất gas.',
    alt: 'Xịt rửa dàn lạnh máy lạnh bằng súng phun nước áp suất cao có bạt hứng',
    image: '/images/home-mockup/card-2-ac-pressure-spray.webp',
    objectPosition: 'center center',
  },
  {
    slug: 'lap-dat-may-lanh',
    Icon: Wrench,
    title: 'Lắp đặt máy lạnh',
    description: 'Cân thước thủy chắc chắn, đi ống đồng gọn thẩm mỹ, hút chân không chuẩn kỹ thuật.',
    alt: 'Cận cảnh đôi tay đo thước thủy và bắt ke giá đỡ máy lạnh lên tường',
    image: '/images/home-mockup/card-3-bracket-hands.webp',
    objectPosition: 'center center',
  },
  {
    slug: 'sua-may-giat',
    Icon: WashingMachine,
    title: 'Sửa chữa máy giặt',
    description: 'Khắc phục lỗi không xả, không vắt, rung lắc mạnh và lỗi bo mạch cửa trên, cửa trước.',
    alt: 'Mở nắp sau máy giặt kiểm tra puly lồng giặt, dây curoa và mô tơ truyền động',
    image: '/images/home-mockup/card-4-washer-motor-belt.webp',
    objectPosition: 'center center',
  },
  {
    slug: 'sua-tu-lanh',
    Icon: Refrigerator,
    title: 'Sửa chữa tủ lạnh',
    description: 'Kiểm tra ngăn mát kém lạnh, đóng tuyết dày, xì gas, hỏng rơ-le khởi động hoặc block.',
    alt: 'Mở khoang máy sau tủ lạnh đo kiểm tra rơ le khởi động và lốc nén bằng đồng hồ điện tử',
    image: '/images/home-mockup/card-5-fridge-relay-probe.webp',
    objectPosition: 'center center',
  },
  {
    slug: 'sua-dien-nuoc',
    Icon: Droplet,
    title: 'Sửa chữa điện nước',
    description: 'Xử lý rò rỉ đường ống nước, nhảy CB mất điện cục bộ, thay vòi sen, bồn rửa và máy bơm.',
    alt: 'Sửa chữa đường ống nước và thiết bị điện nước dân dụng',
    image: '/images/home-mockup/card-6-v8.jpg',
    objectPosition: 'center center',
  },
];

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
  const validSlugs = new Set(services.map((s) => s.slug));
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
        aria-label="Giới thiệu Điện lạnh Minh Nhật"
      >
        <div className={styles.mobileHeroIntro}>
          <p role="heading" aria-level={1}>Bạn cần dịch vụ gì?</p>
          <span>Cần Thơ</span>
        </div>
        <HomeThreeScene selection={equipmentSelection} onEquipmentChange={handleSceneEquipment} />
        <div className={styles.hero3dVeil} aria-hidden="true" />

        <div className={`${styles.container} ${styles.heroInner}`}>
          <div className={styles.heroCopy}>
            <div className={styles.eyebrowPill} data-u216="badge">
              <Snowflake size={16} strokeWidth={2.2} aria-hidden="true" />
              <span>Dịch vụ điện lạnh tại Cần Thơ</span>
            </div>

            <h1 className={styles.heroTitle} aria-label="Điện lạnh Minh Nhật">
              <HeroWords text="Điện lạnh Minh Nhật" />
            </h1>
            <p className={styles.heroTagline} data-u216="description">
              <HeroWords text="Sửa chữa – Vệ sinh – Lắp đặt – Bảo trì" start={4} />
            </p>
            <p className={styles.heroDesc} data-u216="description">
              Sửa máy lạnh, máy giặt, tủ lạnh và điện nước cho gia đình,
              <br className={styles.desktopBr} />
              văn phòng, cửa hàng. Kiểm tra và báo giá trước khi sửa.
            </p>

            <div className={styles.heroActions} data-u216="actions">
              <button
                type="button"
                className={styles.ctaPrimary}
                onClick={() => openModal()}
              >
                <MessageCircleMore size={19} strokeWidth={2.1} aria-hidden="true" />
                <span>Nhận tư vấn ngay</span>
                <ArrowRight size={17} strokeWidth={2.3} aria-hidden="true" />
              </button>
              <a
                className={styles.ctaPhone}
                href={siteContent.phoneHref}
                aria-label={`Gọi ngay ${siteContent.phoneDisplay}`}
              >
                <SolidPhoneIcon className={styles.ctaPhoneIcon} />
                <span>{siteContent.phoneDisplay}</span>
              </a>
            </div>

            <ul className={styles.heroPromises} data-u216="description">
              <li>
                <HeroBoltIcon className={styles.promiseIcon} />
                <div className={styles.promiseText}>
                  <strong>Phản hồi nhanh</strong>
                  <span>Tư vấn kịp thời</span>
                </div>
              </li>
              <li>
                <HeroShieldIcon className={styles.promiseIcon} />
                <div className={styles.promiseText}>
                  <strong>Kỹ thuật</strong>
                  <span>kinh nghiệm</span>
                </div>
              </li>
              <li>
                <HeroAwardIcon className={styles.promiseIcon} />
                <div className={styles.promiseText}>
                  <strong>Bảo hành</strong>
                  <span>rõ ràng</span>
                </div>
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* Floating Equipment Chooser with Staggered Cards (u251) & Cursor Glow (u228) */}
      <StaggeredServiceCards
        className={styles.chooserSection}
        labelledBy="home-chooser-heading"
        animateInitiallyVisible
      >
        <div className={styles.container}>
          <div className={styles.chooserCard}>
            <div className={styles.chooserIntro}>
              <MockupRevealHeading
                id="home-chooser-heading"
                firstLine="Bạn cần hỗ trợ"
                secondLine="thiết bị nào?"
              />
              <span className={styles.chooserBar} aria-hidden="true" />
            </div>

            <CursorGlowGrid className={styles.deviceGrid}>
              {EQUIPMENT_OPTIONS.map((item, index) => {
                const Icon = item.Icon;
                const isSelected = selectedEquipment === item.id;
                return (
                  <motion.button
                    key={item.id}
                    type="button"
                    data-u251-card
                    data-u228-card
                    style={{ '--u251-delay': `${index * 45}ms` } as CSSProperties}
                    aria-pressed={isSelected}
                    className={styles.deviceTile}
                    whileHover={prefersReducedMotion ? undefined : { y: -3 }}
                    whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                    onClick={() => handleSelectEquipment(item.id)}
                  >
                    {isSelected && (
                      <motion.span
                        layoutId="home-device-active-ring"
                        className={styles.deviceActiveRing}
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        aria-hidden="true"
                      />
                    )}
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
                  </motion.button>
                );
              })}
            </CursorGlowGrid>

            <AnimatePresence mode="wait">
              <motion.div
                key={activeOption.id}
                initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className={styles.chooserPreviewTray}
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

          <CursorGlowGrid className={styles.servicesGrid}>
            {MOCKUP_SERVICES.map((item, cardIndex) => {
              const targetHref = validSlugs.has(item.slug)
                ? `/services/${item.slug}`
                : '/services';
              const isHighlighted =
                hasInteracted && activeOption.relatedSlugs.includes(item.slug);
              const ServiceIcon = item.Icon;
              return (
                <Link
                  key={item.slug}
                  href={targetHref}
                  data-u228-card
                  data-u251-card
                  style={
                    {
                      '--u251-delay': `${(cardIndex % 3) * 90}ms`,
                    } as CSSProperties
                  }
                  className={`${styles.serviceCard} ${
                    isHighlighted ? styles.serviceCardHighlighted : ''
                  }`}
                >
                  <div className={styles.serviceMedia}>
                    <Image
                      src={item.image}
                      quality={95}
                      alt={item.alt}
                      fill
                      sizes="(max-width: 640px) 92vw, (max-width: 1024px) 46vw, 380px"
                      className={styles.serviceImg}
                      style={{ objectPosition: item.objectPosition }}
                    />
                    <span className={styles.serviceIconBadge} aria-hidden="true">
                      <ServiceIcon size={20} strokeWidth={2} />
                    </span>
                  </div>
                  <div className={styles.serviceBody}>
                    <h3 className={styles.serviceTitle}>{item.title}</h3>
                    <p className={styles.serviceDesc}>{item.description}</p>
                    <div className={styles.serviceFooter}>
                      <span className={styles.serviceDetails}>
                        Xem chi tiết
                        <ArrowRight
                          className={styles.serviceArrow}
                          size={16}
                          strokeWidth={2.2}
                          aria-hidden="true"
                        />
                      </span>
                      <span className={styles.serviceMeta}>Tại nhà Cần Thơ</span>
                    </div>
                    <span className={styles.serviceCardAccentBar} aria-hidden="true" />
                  </div>
                </Link>
              );
            })}
          </CursorGlowGrid>
          <div className={styles.servicesMore}>
            <Link href="/services" className={styles.servicesMoreLink}>
              <span>
                {services.length > MOCKUP_SERVICES.length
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
                  <li key={step.number}>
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
          <div className={styles.processPanel}>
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

      {/* About Section with Photo Reveal, Word Reveal & Staggered Pillars */}
      <StaggeredServiceCards
        className={styles.aboutSection}
        labelledBy="home-about-heading"
      >
        <div className={styles.container}>
          <div className={styles.aboutGrid}>
            <div className={styles.aboutPhotoVisual} data-reveal="left">
              <div className={styles.aboutPhotoCard}>
                <Image
                  quality={95}
                  src="/images/home-mockup/about-mockup-v4.jpg"
                  alt="Kỹ thuật viên Điện lạnh Minh Nhật bên xe dịch vụ tại Cần Thơ"
                  width={1376}
                  height={768}
                  sizes={halfContentImageSizes}
                  className={styles.aboutImg}
                />
              </div>
              <svg
                className={styles.aboutSlantSvg}
                viewBox="0 0 540 330"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="mnAboutStripeGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--mn-palette-pink)" />
                    <stop offset="100%" stopColor="var(--mn-palette-pink)" />
                  </linearGradient>
                </defs>
                <path
                  d="M495 23 L434 330 L453 330 L512 31 C514 21 509 14 503 14 C498 14 496 18 495 23 Z"
                  fill="url(#mnAboutStripeGrad)"
                />
              </svg>
            </div>

            <div className={styles.aboutCopy}>
              <MockupRevealHeading
                id="home-about-heading"
                firstLine="Về Điện Lạnh Minh Nhật"
              />
              <p data-scroll-description>
                Minh Nhật sửa chữa, vệ sinh và lắp đặt thiết bị điện lạnh, điện nước tại Cần Thơ.
                Thợ kiểm tra tại nhà, giải thích tình trạng máy và báo giá để bạn cân nhắc trước khi làm.
              </p>

              <ul className={styles.aboutPillars}>
                {[
                  { Icon: AboutTeamIcon, lines: ['Đội ngũ', 'chuyên nghiệp'] },
                  { Icon: AboutDiamondIcon, lines: ['Dịch vụ', 'uy tín'] },
                  { Icon: AboutPriceTagIcon, lines: ['Chi phí', 'hợp lý'] },
                  { Icon: AboutSupportIcon, lines: ['Hỗ trợ', 'nhanh chóng'] },
                ].map((pillar, idx) => {
                  const Icon = pillar.Icon;
                  return (
                    <li
                      key={pillar.lines[0]}
                      data-u251-card
                      style={{ '--u251-delay': `${idx * 75}ms` } as CSSProperties}
                    >
                      <span className={styles.pillarIconWrap} aria-hidden="true">
                        <Icon className={styles.pillarIcon} />
                      </span>
                      <div className={styles.pillarLabel}>
                        <span>{pillar.lines[0]}</span>
                        <span>{pillar.lines[1]}</span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </div>
      </StaggeredServiceCards>
    </div>
  );
}

export function HomePreFooterCta({ mobileAbout = false, mobileServices = false }: { mobileAbout?: boolean; mobileServices?: boolean } = {}) {
  const { openModal } = useConsultationModal();
  return (
    <StaggeredServiceCards
      className={`${styles.preFooterBand} ${mobileAbout ? styles.aboutMobileCta : ''} ${mobileServices ? styles.servicesMobileCta : ''}`}
      labelledBy="home-prefooter-heading"
    >
      <div className={styles.container}>
        {mobileServices && <div className={styles.servicesMobileContact}>
          <h2>Chưa biết chọn dịch vụ nào?</h2>
          <p>Mô tả tình trạng thiết bị để Minh Nhật tư vấn.</p>
          <div>
            <a href={siteContent.phoneHref}>Gọi {siteContent.phoneDisplay}</a>
            <a href={siteContent.zalo} target="_blank" rel="noreferrer">Nhắn Zalo</a>
          </div>
        </div>}
        {mobileAbout && <div className={styles.aboutMobileContact}>
          <h2>Cần thợ đến kiểm tra?</h2>
          <p>Liên hệ để Minh Nhật tư vấn và hẹn lịch phù hợp với bạn.</p>
          <div>
            <a href={siteContent.phoneHref}>Gọi {siteContent.phoneDisplay}</a>
            <a href={siteContent.zalo} target="_blank" rel="noreferrer">Nhắn Zalo</a>
          </div>
        </div>}
        <div className={styles.preFooterCard} data-u251-card>
          <div className={styles.preFooterLead}>
            <span className={styles.preFooterIconWrap} aria-hidden="true">
              <PreFooterChatIcon className={styles.preFooterChatIcon} />
            </span>
            <div>
              <MockupRevealHeading
                id="home-prefooter-heading"
                firstLine="Nhận tư vấn miễn phí"
              />
              <p data-scroll-description>
                Cho Minh Nhật biết máy đang gặp lỗi gì để được tư vấn và hẹn thợ.
              </p>
            </div>
          </div>

          <div className={styles.preFooterActions}>
            <button
              type="button"
              className={styles.ctaPrimary}
              onClick={() => openModal()}
            >
              <span>Nhận tư vấn ngay</span>
              <ArrowRight size={17} strokeWidth={2.3} aria-hidden="true" />
            </button>
            <a
              className={styles.ctaPhonePreFooter}
              href={siteContent.phoneHref}
              aria-label={`Gọi tư vấn ${siteContent.phoneDisplay}`}
            >
              <SolidPhoneIcon className={styles.ctaPhoneIcon} />
              <span>{siteContent.phoneDisplay}</span>
            </a>
          </div>
        </div>
      </div>
    </StaggeredServiceCards>
  );
}
