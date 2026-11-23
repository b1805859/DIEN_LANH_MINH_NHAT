'use client';

import { motion, useScroll, useSpring } from 'framer-motion';

/**
 * Top viewport reading/scroll progress bar using GPU-only scaleX transform.
 */
export function ScrollProgressBar() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 220,
    damping: 32,
    restDelta: 0.001,
  });

  return (
    <motion.div
      aria-hidden="true"
      className="motion-reduce:hidden pointer-events-none fixed inset-x-0 top-0 z-[65] h-[3px] origin-left bg-gradient-to-r from-[#ffa513] via-[#fb485e] to-[#b70979] shadow-[0_0_12px_rgba(218,41,112,0.55)]"
      style={{ scaleX }}
    />
  );
}
