'use client';

import { useId, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

/** CSS keeps the full desktop content in place; only mobile uses the disclosure. */
export function MobileDisclosure({
  title,
  hint,
  className = '',
  defaultOpen = false,
  children,
}: {
  title: string;
  hint?: string;
  className?: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(defaultOpen);
  const contentId = useId();
  return (
    <div className={`mn-mobile-disclosure ${className}`} data-expanded={expanded}>
      <button
        className="mn-disclosure-toggle"
        type="button"
        aria-expanded={expanded}
        aria-controls={contentId}
        onClick={() => setExpanded((value) => !value)}
      >
        <span>
          {title}
          {hint && <small>{hint}</small>}
        </span>
        <ChevronDown size={20} aria-hidden="true" />
      </button>
      <div className="mn-disclosure-body" id={contentId}>
        {children}
      </div>
    </div>
  );
}
