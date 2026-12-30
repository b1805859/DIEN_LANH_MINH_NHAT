'use client';

import { useId, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import styles from './home-footer.module.css';

export function FooterLinkAccordion({
  title,
  count,
  children,
}: {
  title: string;
  count?: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  return (
    <div
      className={styles.linkGroupCol}
      data-scroll-reveal-group
      data-mobile-open={open}
    >
      <h2 className={styles.colHeading}>
        <span>{title}</span>
        <span className={styles.headingUnderline} aria-hidden="true" />
      </h2>

      <button
        type="button"
        className={styles.mobileAccordionToggle}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span>
          {title}
          {typeof count === 'number' ? ` (${count})` : ''}
        </span>
        <ChevronDown
          size={17}
          strokeWidth={2.2}
          className={styles.mobileAccordionChevron}
          aria-hidden="true"
        />
      </button>

      <div id={panelId} className={styles.accordionContent}>
        {children}
      </div>
    </div>
  );
}
