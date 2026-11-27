import { motion, useReducedMotion } from 'framer-motion';
import type { ReactNode } from 'react';

/** Fade + 12px slide over 180 ms; no movement and no duration under reduced motion. */
export function PageTransition({ children }: { children: ReactNode }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, x: 12 }}
      animate={{ opacity: 1, x: 0 }}
      exit={reduce ? { opacity: 1 } : { opacity: 0, x: -12 }}
      transition={{ duration: reduce ? 0 : 0.18, ease: 'easeOut' }}
    >
      {children}
    </motion.div>
  );
}
