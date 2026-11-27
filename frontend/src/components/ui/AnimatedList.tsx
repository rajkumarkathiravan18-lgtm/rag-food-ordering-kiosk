import { motion, useReducedMotion } from 'framer-motion';
import { Children, type ReactNode } from 'react';
import { cn } from '../../lib/utils';

export function AnimatedList({ children, className }: { children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={cn('grid gap-3', className)}
      initial="hidden"
      animate="visible"
      variants={{ visible: { transition: { staggerChildren: reduce ? 0 : 0.05 } } }}
    >
      {Children.toArray(children).map((child, i) => (
        <motion.div key={i} variants={{ hidden: reduce ? { opacity: 1 } : { opacity: 0, y: 10 }, visible: { opacity: 1, y: 0 } }}>
          {child}
        </motion.div>
      ))}
    </motion.div>
  );
}
