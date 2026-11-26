'use client';

import { motion } from 'framer-motion';
import { useMotionBudget } from '@/components/ui/use-motion-budget';
import type { ReactNode } from 'react';

/**
 * Small lift/press feedback. The sheen stays centered so pointer movement
 * does not trigger layout reads or repaint a gradient on every event.
 */
export function TactileCard({
  children,
  className = '',
  lift = 2,
}: {
  children: ReactNode;
  className?: string;
  lift?: number;
}) {
  const prefersReducedMotion = useMotionBudget() === 'reduced';

  return (
    <motion.div
      tabIndex={-1}
      whileHover={prefersReducedMotion ? undefined : { y: -lift }}
      whileTap={prefersReducedMotion ? undefined : { scale: 0.99 }}
      transition={{ type: 'spring', stiffness: 380, damping: 28, mass: 0.8 }}
      className={`mn-tactile-card ${className}`.trim()}
    >
      {children}
    </motion.div>
  );
}
