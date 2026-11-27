import { motion, useReducedMotion, type HTMLMotionProps } from 'framer-motion';
import { cn } from '../../lib/utils';

interface Props extends HTMLMotionProps<'div'> { hover?: boolean; }

/** Surface card in Crunchbox tokens (warm surface, line border) with a gentle hover lift. */
export function GlassCard({ className, hover = true, children, ...rest }: Props) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={hover && !reduce ? { y: -3, boxShadow: '0 10px 30px rgba(30,25,18,0.10)' } : undefined}
      transition={{ duration: 0.2 }}
      className={cn('rounded-kiosk border border-line bg-surface/95 p-5 shadow-sm backdrop-blur', className)}
      {...rest}
    >
      {children}
    </motion.div>
  );
}
