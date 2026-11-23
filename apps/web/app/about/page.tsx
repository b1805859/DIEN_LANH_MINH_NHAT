import Image from 'next/image';
import { Icon, Reasons, SectionHeading, workingReasons } from '@/components/redesign/ui';
import { AboutFamilyHero } from '@/components/redesign/about-family-hero';
import { ServiceArea } from '@/components/redesign/service-area';
import { siteContent } from '@/lib/content/site-content';
import { buildMetadata } from '@/lib/seo/metadata';
import { contentImageSizes } from '@/lib/image-sizes';
import { CountUp } from '@/components/ui/count-up';
import { MessagesSquare, Clock3, BadgeCheck, Headset } from 'lucide-react';
import styles from './about-page.module.css';
const workingIcons = [MessagesSquare, Clock3, BadgeCheck, Headset];
export const metadata = buildMetadata({
  title: 'Giới thiệu Điện Lạnh Minh Nhật',
  description: 'Minh Nhật nhận sửa máy lạnh, máy giặt, tủ lạnh và điện nước tại nhà ở Cần Thơ.',
  path: '/about',
});
export default function AboutPage() {
  return (
    <main className={`mn-reference-page mn-about-page ${styles.page}`}>
      <AboutFamilyHero />
      <div className={`mn-container ${styles.content}`}>
        <div className={styles.mobileFacts} aria-label="Điểm nổi bật của Minh Nhật">
          {siteContent.aboutFacts.map(({ value, label }) => (
            <div key={label}><strong>{value}</strong><span>{label}</span></div>
          ))}
        </div>
        <div className={`mn-tone-section mn-tone-light ${styles.desktopFacts}`} aria-label="Điểm nổi bật của Minh Nhật">
          <div className="mn-about-facts mn-panel" data-reveal="in">
            {siteContent.aboutFacts.map(({ value, label }, index) => (
              <div
                key={label}
                data-reveal="in"
                style={{ '--d': `${index * 0.08}s` } as React.CSSProperties}
              >
                <span className="mn-fact-icon">
                  <Icon name={['shield', 'users', 'shield'][index]} />
                </span>
                <div>
                  <strong><CountUp value={value} /></strong>
                  <span>{label}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
        <section className={styles.mobileWork} aria-labelledby="about-mobile-work-heading">
          <p className={styles.kicker}>Rõ ràng trong từng việc</p>
          <h2 id="about-mobile-work-heading">Cách Minh Nhật làm việc</h2>
          <ul>
            {workingReasons.map(([, title, description], index) => {
              const WorkingIcon = workingIcons[index];
              return <li key={title}>
                <span className={styles.workIcon}><WorkingIcon aria-hidden="true" /></span>
                <div><h3>{title}</h3><p>{description}.</p></div>
              </li>;
            })}
          </ul>
        </section>
        <section className={`mn-tone-section mn-tone-content ${styles.desktopWork}`}>
          <SectionHeading title="Cách Minh Nhật làm việc" />
          <Reasons />
        </section>
        <section className={`mn-tone-section mn-tone-light mn-team-section ${styles.team}`} aria-label="Đội ngũ Minh Nhật">
          <div className={styles.mobileTeamHeading}>
            <p className={styles.kicker}>Đội ngũ Minh Nhật</p>
            <h2>Chuẩn bị kỹ trước<br />mỗi công việc</h2>
          </div>
          <div className="mn-team-photo" data-reveal="">
            <Image loading="eager"
              src={siteContent.images.team}
              quality={92}
              fill
              sizes={contentImageSizes}
              alt="Ảnh minh họa bốn kỹ thuật viên Minh Nhật chuẩn bị dụng cụ và kiểm tra danh sách công việc trong căn hộ"
            />
          </div>
          <p className="mn-image-note">Hình ảnh minh họa dịch vụ.</p>
        </section>
        <div className="mn-tone-section mn-tone-deep mn-shared-coverage-section">
          <ServiceArea />
        </div>
      </div>
    </main>
  );
}
