import Image from 'next/image';
import type { CSSProperties } from 'react';
import { Headset, Phone, Info, MapPin, Clock, Zap, Handshake, CalendarCheck, Users, Mail } from 'lucide-react';
import { HeroWords } from '@/components/home-ice-blue/hero-words';
import { ConsultationForm } from '@/components/forms/consultation-form';
import { siteContent } from '@/lib/content/site-content';
import { ContactMap } from './service-area';
import styles from './contact-page.module.css';

const commitments = [
  { icon: Zap, title: 'Phản hồi nhanh', text: 'Tiếp nhận và liên hệ sớm' },
  { icon: Handshake, title: 'Tư vấn tận tâm', text: 'Giải đáp rõ ràng, chi tiết' },
  { icon: CalendarCheck, title: 'Hỗ trợ linh hoạt', text: 'Theo thời gian phù hợp với bạn' },
  { icon: Users, title: 'Đội ngũ chuyên nghiệp', text: 'Kỹ thuật viên giàu kinh nghiệm' },
];

export function ContactPageContent() {
  return (
    <main className={`mn-contact-page ${styles.page}`}>
      <div className="mn-container">
        <section className={styles.hero} aria-labelledby="contact-title" data-u216-hero>
          <Image
            src={siteContent.images.contact}
            alt="Nhân viên Minh Nhật đến tư vấn điện lạnh tại nhà"
            data-u216="backdrop"
            fill
            priority
            quality={95}
            sizes="(max-width: 680px) max(400px, 100vw), 860px"
            className={styles.heroImage}
          />
          <div className={styles.heroShade} />
          <div className={styles.heroCopy}>
            <h1 id="contact-title" aria-label="Liên hệ và tư vấn">
              <HeroWords text="Liên hệ" /><br />
              <span><HeroWords text="và tư vấn" start={2} /></span>
            </h1>
            <p data-u216="description">Gọi, nhắn Zalo hoặc để lại thông tin để nhân viên Minh Nhật gọi lại tư vấn.</p>
          </div>
          <svg className={styles.heroWave} viewBox="0 0 800 110" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="contact-wave"><stop stopColor="#0084FF" /><stop offset=".5" stopColor="#0084FF" /><stop offset="1" stopColor="#0084FF" /></linearGradient></defs><path d="M0 110C350 110 600 80 800 0V110Z" fill="#0084FF" /><path d="M0 110C350 110 600 100 800 25V110Z" fill="url(#contact-wave)" /></svg>
        </section>
        <div className={styles.layout}>
          <section id="tu-van" className={styles.panel} aria-labelledby="consultation-heading" tabIndex={-1} data-reveal="left">
            <span id="dat-lich" className={styles.legacyAnchor} aria-hidden="true" />
            <header className={styles.heading}>
              <Headset aria-hidden="true" />
              <div><h2 id="consultation-heading">Để lại thông tin tư vấn</h2><p>Nhân viên Minh Nhật sẽ gọi lại để trao đổi về tình trạng máy và giải đáp thắc mắc của bạn.</p></div>
            </header>
            <div className={styles.form}><ConsultationForm /></div>
          </section>
          <section className={`${styles.panel} ${styles.details}`} aria-labelledby="contact-heading" data-reveal="right" style={{ '--d': '0.08s' } as CSSProperties}>
            <header className={styles.heading}><Info aria-hidden="true" /><h2 id="contact-heading">Thông tin liên hệ</h2></header>
            <div className={styles.methods}>
              <a href={siteContent.phoneHref}><Phone aria-hidden="true" /><span><small>Hotline</small><strong>{siteContent.phoneDisplay}</strong></span></a>
              <a href={siteContent.zalo} target="_blank" rel="noreferrer"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M8 26 3 29l1-8a13 13 0 1 1 4 5Z" fill="none" stroke="currentColor" strokeWidth="1.8" /><text x="6" y="19" fill="currentColor" stroke="none" fontSize="10" fontWeight="700">Zalo</text></svg><span><small>Zalo hỗ trợ</small><strong>Nhắn tin qua Zalo</strong></span></a>
              <div><MapPin aria-hidden="true" /><span><small>Địa chỉ</small><strong title={siteContent.address}>Cần Thơ</strong></span></div>
              <div><Clock aria-hidden="true" /><span><small>Giờ làm việc</small><strong>{siteContent.workDays}: {siteContent.workHours}</strong></span></div>
            </div>
            <ContactMap />
            {siteContent.email && <a className={styles.email} href={`mailto:${siteContent.email}`}><Mail size={16} aria-hidden="true" />{siteContent.email}</a>}
          </section>
        </div>
        <section className={styles.commitments} aria-label="Cam kết hỗ trợ">
          {commitments.map(({icon: Icon, title, text}, index) => (
            <div key={title} data-reveal="" style={{ '--d': `${index * 65}ms` } as CSSProperties}>
              <Icon aria-hidden="true" />
              <span><strong>{title}</strong><small>{text}</small></span>
            </div>
          ))}
        </section>
      </div>
    </main>
  );
}
