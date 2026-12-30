'use client';

import { ArrowRight } from 'lucide-react';
import { StaggeredServiceCards } from '@/components/home-ice-blue/staggered-service-cards';
import { PreFooterChatIcon, SolidPhoneIcon } from '@/components/home-mockup/appliance-icons';
import { MockupRevealHeading } from '@/components/home-mockup/mockup-reveal-heading';
import { useConsultationModal } from '@/components/forms/consultation-modal';
import { siteContent } from '@/lib/content/site-content';
import styles from './home-mockup.module.css';

export function HomePreFooterCta({
  mobileAbout = false,
  mobileServices = false,
}: {
  mobileAbout?: boolean;
  mobileServices?: boolean;
} = {}) {
  const { openModal } = useConsultationModal();
  return (
    <StaggeredServiceCards
      className={`${styles.preFooterBand} ${mobileAbout ? styles.aboutMobileCta : ''} ${mobileServices ? styles.servicesMobileCta : ''}`}
      labelledBy="home-prefooter-heading"
    >
      <div className={styles.container}>
        {mobileServices && (
          <div className={styles.servicesMobileContact}>
            <h2>Chưa biết chọn dịch vụ nào?</h2>
            <p>Mô tả tình trạng thiết bị để Minh Nhật tư vấn.</p>
            <div>
              <a href={siteContent.phoneHref}>Gọi {siteContent.phoneDisplay}</a>
              <a href={siteContent.zalo} target="_blank" rel="noreferrer">Nhắn Zalo</a>
            </div>
          </div>
        )}
        {mobileAbout && (
          <div className={styles.aboutMobileContact}>
            <h2>Cần thợ đến kiểm tra?</h2>
            <p>Liên hệ để Minh Nhật tư vấn và hỗ trợ phù hợp với bạn.</p>
            <div>
              <a href={siteContent.phoneHref}>Gọi {siteContent.phoneDisplay}</a>
              <a href={siteContent.zalo} target="_blank" rel="noreferrer">Nhắn Zalo</a>
            </div>
          </div>
        )}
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
                Cho Minh Nhật biết máy đang gặp lỗi gì để được tư vấn nhanh chóng.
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
              <span className={styles.phoneIconBadge} aria-hidden="true">
                <SolidPhoneIcon className={styles.ctaPhoneIcon} size={15} />
              </span>
              <span>{siteContent.phoneDisplay}</span>
            </a>
          </div>
        </div>
      </div>
    </StaggeredServiceCards>
  );
}
