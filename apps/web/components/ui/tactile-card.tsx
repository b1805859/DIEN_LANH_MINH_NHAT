import type { ReactNode } from 'react';

/**
 * Layout wrapper for interactive cards. The link/button inside owns its
 * hover, pressed and focus feedback so nested motion does not stack.
 */
export function TactileCard({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`mn-card-frame ${className}`.trim()}>{children}</div>
  );
}
