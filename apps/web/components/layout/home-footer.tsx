import Image from 'next/image';
import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Clock,
  Facebook,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Wrench,
  Youtube,
} from 'lucide-react';
import { MinhNhatLogoMark } from '@/components/brand/minh-nhat-logo';
import { serviceCards, siteContent } from '@/lib/content/site-content';
import type { WebsiteService } from '@/lib/content/website-content';
import { integrationSettings } from '@/lib/integrations/settings';
import styles from './home-footer.module.css';

const servicesList = [
  { title: 'Sửa chữa máy lạnh', href: '/services/sua-may-lanh' },
  { title: 'Vệ sinh máy lạnh', href: '/services/ve-sinh-may-lanh' },
  { title: 'Lắp đặt, di dời máy lạnh', href: '/services/lap-dat-may-lanh' },
  { title: 'Sửa chữa máy giặt', href: '/services/sua-may-giat' },
  { title: 'Vệ sinh máy giặt', href: '/services/ve-sinh-may-giat' },
  { title: 'Sửa chữa tủ lạnh', href: '/services/sua-tu-lanh' },
  { title: 'Sửa điện nước dân dụng', href: '/services/sua-dien-nuoc' },
];

const areasList = [
  { name: 'Quận Ninh Kiều', href: '/areas/ninh-kieu' },
  { name: 'Quận Cái Răng', href: '/areas/cai-rang' },
  { name: 'Quận Bình Thủy', href: '/areas/binh-thuy' },
  { name: 'Quận Ô Môn', href: '/areas/o-mon' },
  { name: 'Phong Điền & các quận lân cận', href: '/contact' },
];

export function HomeFooter({ services }: { services: WebsiteService[] }) {
  const links = servicesList.flatMap((link) => {
    const slug = link.href.split('/').at(-1);
    const service = services.find((item) => item.slug === slug);
    if (!service) return [];
    const original = serviceCards.find((item) => item.slug === slug);
    return [{ ...link, title: service.title === original?.title ? link.title : service.title }];
  });

  // Format address nicely without raw Plus Codes
  const cleanAddress = siteContent.address
    ? siteContent.address.replace(/^XP8W\+263,\s*Unnamed,\s*Road,\s*/i, '').trim()
    : 'Cái Răng, TP. Cần Thơ';
  const displayAddress = cleanAddress.startsWith('Cái Răng')
    ? `${cleanAddress} (Phục vụ tận nơi toàn thành phố)`
    : cleanAddress;

  return (
    <footer className={`mn-footer mn-home-footer ${styles.footerWrapper}`}>

      <div className={styles.glowBorder} aria-hidden="true" />

      <div className={styles.container}>
        {/* Lưới 4 cột cân đối */}
        <div className={styles.grid}>
          {/* Cột 1: Thương hiệu, giới thiệu & giờ làm việc */}
          <div className={styles.brandCol} data-scroll-reveal-group>
            <Link href="/" className={styles.brandLink} aria-label="Điện Lạnh Minh Nhật – Trang chủ">
              <MinhNhatLogoMark idPrefix="home-footer-modern" />
              <span className={styles.brandText}>
                <span className={styles.brandTitle}>ĐIỆN LẠNH</span>
                <span className={styles.brandName}>MINH NHẬT</span>
                <span className={styles.brandLoc}>CẦN THƠ</span>
              </span>
            </Link>

            <p className={styles.brandDesc}>
              Dịch vụ sửa chữa, vệ sinh, lắp đặt máy lạnh, máy giặt, tủ lạnh và điện nước dân dụng tại nhà uy tín khắp TP. Cần Thơ.
            </p>

            <div className={styles.workHours}>
              <div className={styles.workHoursHeader}>
                <span className={styles.workHoursLabel}>
                  <Clock size={14} aria-hidden="true" />
                  <strong>Giờ phục vụ</strong>
                </span>
                <span className={styles.workHoursTime}>{siteContent.workHours}</span>
              </div>
              <span className={styles.workHoursSub}>
                {siteContent.workDays} · Có thể nhắn Zalo đặt lịch ngoài giờ
              </span>
            </div>
          </div>

          {/* Cột 2: Danh mục dịch vụ chính */}
          <div data-scroll-reveal-group>
            <h2 className={styles.colHeading}>
              <span>Dịch vụ tận nơi</span>
              <span className={styles.headingUnderline} aria-hidden="true" />
            </h2>
            <ul className={styles.linkList}>
              {links.map((service) => (
                <li key={service.href}>
                  <Link href={service.href} className={styles.navLink}>
                    <ChevronRight size={14} aria-hidden="true" />
                    <span>{service.title}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Cột 3: Khu vực phục vụ & chỉ đường */}
          <div data-scroll-reveal-group>
            <h2 className={styles.colHeading}>
              <span>Khu vực phục vụ</span>
              <span className={styles.headingUnderline} aria-hidden="true" />
            </h2>
            <ul className={styles.linkList}>
              {areasList.map((area) => (
                <li key={area.name}>
                  <Link href={area.href} className={styles.navLink}>
                    <ChevronRight size={14} aria-hidden="true" />
                    <span>{area.name}</span>
                  </Link>
                </li>
              ))}
            </ul>

            {integrationSettings.googleMapsUrl && (
              <div className={styles.mapLinkWrap}>
                <a
                  href={integrationSettings.googleMapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className={styles.mapLink}
                >
                  <MapPin size={14} aria-hidden="true" />
                  <span>Xem chỉ đường Google Maps</span>
                  <ArrowRight size={13} aria-hidden="true" />
                </a>
              </div>
            )}
          </div>

          {/* Cột 4: Thông tin liên hệ & Hotline */}
          <div className={styles.contactCol} data-scroll-reveal-group>
            <h2 className={styles.colHeading}>
              <span>Thông tin liên hệ</span>
              <span className={`${styles.headingUnderline} ${styles.headingUnderlineWarm}`} aria-hidden="true" />
            </h2>

            {/* Thẻ Hotline lớn */}
            <a
              href={siteContent.phoneHref}
              className={styles.hotlineBox}
              aria-label={`Gọi hotline: ${siteContent.phoneDisplay}`}
            >
              <span className={styles.hotlineIcon}>
                <Phone size={20} strokeWidth={2.3} aria-hidden="true" />
              </span>
              <span className={styles.hotlineCopy}>
                <span className={styles.hotlineLabel}>Hotline tư vấn</span>
                <span className={styles.hotlineNumber}>{siteContent.phoneDisplay}</span>
              </span>
            </a>

            {/* Địa chỉ & bản đồ */}
            <a
              href={integrationSettings.googleMapsUrl}
              target="_blank"
              rel="noreferrer"
              className={styles.contactItem}
            >
              <MapPin size={16} aria-hidden="true" />
              <span>{displayAddress}</span>
            </a>

            {/* Email nếu có */}
            {siteContent.email && (
              <a href={`mailto:${siteContent.email}`} className={styles.contactItem}>
                <Mail size={16} aria-hidden="true" />
                <span>{siteContent.email}</span>
              </a>
            )}

            {/* Hàng nút Zalo + Mạng xã hội */}
            <div className={styles.contactActions}>
              <a
                href={siteContent.zalo}
                target="_blank"
                rel="noreferrer"
                className={styles.zaloAction}
                aria-label="Nhắn tin Zalo với kỹ thuật viên Minh Nhật"
              >
                <Image quality={95} loading="eager" src="/icons/zalo.svg" width={19} height={19} alt="" />
                <span>Nhắn Zalo kỹ thuật</span>
              </a>

              {integrationSettings.facebookUrl && (
                <a
                  href={integrationSettings.facebookUrl}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Facebook Điện Lạnh Minh Nhật"
                  className={styles.socialBtn}
                >
                  <Facebook size={17} aria-hidden="true" />
                </a>
              )}

              {integrationSettings.youtubeUrl && (
                <a
                  href={integrationSettings.youtubeUrl}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="YouTube Điện Lạnh Minh Nhật"
                  className={styles.socialBtn}
                >
                  <Youtube size={17} aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
        </div>

        {/* Thanh cam kết chất lượng ngang */}
        <div className={styles.trustBar} aria-label="Cam kết chất lượng dịch vụ" data-scroll-reveal-group>
          <div className={styles.trustItem}>
            <span className={styles.trustIcon} aria-hidden="true">
              <CheckCircle2 size={17} />
            </span>
            <span className={styles.trustText}>
              <strong>Có mặt sau 30 phút</strong> hẹn lịch tại Cần Thơ
            </span>
          </div>
          <div className={styles.trustItem}>
            <span className={styles.trustIcon} aria-hidden="true">
              <ShieldCheck size={17} />
            </span>
            <span className={styles.trustText}>
              <strong>Báo giá minh bạch</strong> trước khi tiến hành
            </span>
          </div>
          <div className={styles.trustItem}>
            <span className={styles.trustIcon} aria-hidden="true">
              <Wrench size={17} />
            </span>
            <span className={styles.trustText}>
              <strong>Bảo hành 3 – 6 tháng</strong> chu đáo, tận tâm
            </span>
          </div>
        </div>

        {/* Thanh chân trang (Copyright & Legal) */}
        <div className={styles.bottomBar} data-scroll-reveal-group>
          <p className={styles.copyright}>
            © {new Date().getFullYear()} Điện Lạnh Minh Nhật. Tất cả quyền được bảo lưu.
          </p>
          <div className={styles.legalLinks}>
            <Link href="/privacy-policy" className={styles.legalLink}>
              Chính sách bảo mật
            </Link>
            <Link href="/terms-of-service" className={styles.legalLink}>
              Điều khoản sử dụng
            </Link>
            <Link href="/contact" className={styles.legalLink}>
              Liên hệ hỗ trợ
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
