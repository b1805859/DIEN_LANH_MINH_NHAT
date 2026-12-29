import { HeroWords } from '@/components/home-ice-blue/hero-words';
import Link from 'next/link';
import { getHeroImagePresentation } from '@/lib/image-sizes';
import type { CSSProperties } from 'react';
import Image from 'next/image';
import {
  AirVent,
  ArrowRight,
  ClipboardList,
  Clock3,
  Droplets,
  Gauge,
  MapPin,
  Phone,
  Plug,
  Refrigerator,
  ShieldCheck,
  Snowflake,
  Users,
  WashingMachine,
  Wind,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { siteContent } from '@/lib/content/site-content';
import { PageHeroAtmosphere } from './page-hero-atmosphere';
const icons: Record<string, LucideIcon> = {
  snowflake: Snowflake,
  wind: Wind,
  airvent: AirVent,
  washer: WashingMachine,
  fridge: Refrigerator,
  plug: Plug,
  gauge: Gauge,
  droplet: Droplets,
  shield: ShieldCheck,
  clock: Clock3,
  users: Users,
  zap: Zap,
  list: ClipboardList,
  pin: MapPin,
  wrench: Wrench,
};
export function Icon({ name, className = '' }: { name: string; className?: string }) {
  const Component = icons[name] || Snowflake;
  return <Component className={className} strokeWidth={1.65} aria-hidden="true" />;
}
function Eyebrow({ children, entrance }: { children: React.ReactNode; entrance?: boolean }) {
  return (
    <span className="mn-eyebrow" data-u216={entrance ? 'badge' : undefined}>
      <Snowflake size={17} />
      {children}
      <span>›</span>
    </span>
  );
}
export function Actions({ consultation = false }: { consultation?: boolean }) {
  return (
    <div className="mn-actions">
      {consultation ? (
        <Link className="mn-button" href="/contact#tu-van">
          Nhận tư vấn <ArrowRight size={18} />
        </Link>
      ) : (
        <a className="mn-button" href={siteContent.phoneHref}>
          <Phone size={18} />
          Gọi ngay {siteContent.phoneDisplay}
          <ArrowRight size={17} />
        </a>
      )}
      <a
        href={siteContent.zalo}
        target="_blank"
        rel="noreferrer"
        className="mn-button mn-button-secondary"
      >
        <Image quality={95} loading="eager" src="/icons/zalo.svg" width={32} height={32} alt="Zalo" />
        <span>
          Nhắn Zalo<small>Gửi ảnh tình trạng máy</small>
        </span>
      </a>
    </div>
  );
}
export function SectionHeading({
  label,
  title,
  accent,
  href,
}: {
  label?: string;
  title: string;
  accent?: string;
  href?: string;
}) {
  return (
    <div className="mn-section-heading" data-reveal="">
      <div>
        {label && <p className="mn-kicker">{label}</p>}
        <h2>
          {title} {accent && <em>{accent}</em>}
        </h2>
      </div>
      {href && (
        <Link href={href} className="mn-text-link">
          Xem tất cả <ArrowRight size={17} />
        </Link>
      )}
    </div>
  );
}
export function PageHero({
  title,
  accent,
  description,
  image = siteContent.images.services,
  imageAlt = 'Không gian và dịch vụ điện lạnh Minh Nhật – ảnh minh họa',
  imagePosition,
  insetImage = false,
  label = 'Điện lạnh tận nơi tại Cần Thơ',
  className = '',
  showEyebrow = true,
  showAtmosphere = true,
}: {
  title: string;
  accent?: string;
  description?: string;
  image?: string;
  imageAlt?: string;
  imagePosition?: string;
  insetImage?: boolean;
  label?: string;
  className?: string;
  showEyebrow?: boolean;
  showAtmosphere?: boolean;
}) {
  const presentation = getHeroImagePresentation(image);
  const isWideBanner = presentation.maxWidth / Math.max(1, presentation.maxHeight) > 2.2;
  const resolvedPosition =
    imagePosition ?? (image === siteContent.images.services ? '80% center' : undefined);
  return (
    <section className={`mn-container mn-page-hero ${className}`} data-u216-hero data-inset-image={insetImage || undefined}
      style={{
        '--mn-hero-photo-width': `${presentation.maxWidth}px`,
        '--mn-hero-photo-height': `${presentation.maxHeight}px`,
        ...(isWideBanner ? { '--mn-mobile-hero-pos': '92% 20%' } : {}),
      } as CSSProperties}>
      <Image
        src={image}
        data-u216="backdrop"
        fill
        priority
        loading="eager"
        quality={95}
        sizes={presentation.sizes}
        alt={imageAlt}
        style={resolvedPosition ? { objectPosition: resolvedPosition } : undefined}
      />
      {showAtmosphere && <PageHeroAtmosphere image={image} heroClassName={className} />}
      <div className="mn-page-hero-shade" />
      <svg className="mn-page-hero-wave" viewBox="0 0 640 160" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="mnInnerWaveLight" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="var(--mn-palette-peach)" stopOpacity="0.88" />
            <stop offset="100%" stopColor="var(--mn-palette-pink)" stopOpacity="0.95" />
          </linearGradient>
          <linearGradient id="mnInnerWaveDeep" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="var(--mn-palette-pink)" stopOpacity="0.94" />
            <stop offset="100%" stopColor="var(--mn-palette-pink)" stopOpacity="0.98" />
          </linearGradient>
        </defs>
        <path d="M120 160 C275 152, 435 110, 640 24 L640 160 Z" fill="url(#mnInnerWaveLight)" />
        <path d="M210 160 C365 148, 505 112, 640 48 L640 160 Z" fill="url(#mnInnerWaveDeep)" />
      </svg>
      <div className="mn-container">
        {showEyebrow && <Eyebrow entrance>{label}</Eyebrow>}
        <h1 aria-label={accent ? `${title} ${accent}` : title}>
          <HeroWords text={title} />
          {accent && (
            <>
              <br />
              <em><HeroWords text={accent} start={title.trim().split(/\s+/).length} /></em>
            </>
          )}
        </h1>
        {description && <p data-u216="description">{description}</p>}
      </div>
    </section>
  );
}
export const workingReasons = [
  ['users', 'Hỏi rõ tình trạng máy', 'Bạn mô tả lỗi đang gặp để Minh Nhật tư vấn trước'],
  ['clock', 'Thống nhất thời gian', 'Xác nhận địa chỉ và thời gian thuận tiện với bạn'],
  ['shield', 'Báo giá trước khi sửa', 'Bạn đồng ý chi phí rồi thợ mới làm'],
  ['wrench', 'Hỗ trợ sau khi sửa', 'Liên hệ lại nếu máy còn gặp lỗi'],
] as const;

export function Reasons() {
  return (
    <div className="mn-reasons">
      {workingReasons.map(([icon, title, desc], idx) => (
        <article
          key={title}
          data-reveal=""
          style={{ '--d': `${idx * 0.08}s` } as React.CSSProperties}
        >
          <Icon name={icon} />
          <h3>{title}</h3>
          <p>{desc}</p>
        </article>
      ))}
    </div>
  );
}
