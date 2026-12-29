import type { CSSProperties } from 'react';
import { BadgeCheck, Clock3, Headset, MessagesSquare } from 'lucide-react';
import { Icon, Reasons, SectionHeading, workingReasons } from '@/components/redesign/ui';
import { CountUp } from '@/components/ui/count-up';
import { siteContent } from '@/lib/content/site-content';
import styles from './about-sections.module.css';

const workingIcons = [MessagesSquare, Clock3, BadgeCheck, Headset];

export function AboutFactsSection() {
  return (
    <div className={styles.factsBand}>
      <div className={styles.container}>
        <div className={styles.mobileFacts} aria-label="Điểm nổi bật của Minh Nhật" data-reveal="">
          {siteContent.aboutFacts.map(({ value, label }) => (
            <div key={label}>
              <strong>{value}</strong>
              <span>{label}</span>
            </div>
          ))}
        </div>

        <div className={styles.desktopFacts} aria-label="Điểm nổi bật của Minh Nhật">
          <div className={styles.factsCard} data-reveal="up">
            {siteContent.aboutFacts.map(({ value, label }, index) => (
              <div
                key={label}
                className={styles.factCell}
              >
                <span className={styles.factIcon}>
                  <Icon name={['shield', 'users', 'shield'][index]} />
                </span>
                <div>
                  <strong>
                    <CountUp value={value} />
                  </strong>
                  <span>{label}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function AboutWorkSection() {
  return (
    <div id="cach-lam-viec" className={styles.workBand}>
      <div className={styles.container}>
        <section className={styles.mobileWork} aria-labelledby="about-mobile-work-heading">
          <p className={styles.kicker} data-reveal="">
            Rõ ràng trong từng việc
          </p>
          <h2 id="about-mobile-work-heading" data-reveal="">
            Cách Minh Nhật làm việc
          </h2>
          <ul>
            {workingReasons.map(([, title, description], index) => {
              const WorkingIcon = workingIcons[index];
              return (
                <li
                  key={title}
                  data-reveal=""
                  style={{ '--d': `${index * 60}ms` } as CSSProperties}
                >
                  <span className={styles.workIcon}>
                    <WorkingIcon aria-hidden="true" />
                  </span>
                  <div>
                    <h3>{title}</h3>
                    <p>{description}.</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        <section className={styles.desktopWork} aria-label="Cách Minh Nhật làm việc">
          <SectionHeading title="Cách Minh Nhật làm việc" />
          <div className={styles.reasonsScope}>
            <Reasons />
          </div>
        </section>
      </div>
    </div>
  );
}
