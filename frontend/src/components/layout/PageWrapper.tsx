import { motion, useReducedMotion } from 'framer-motion';
import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

interface Props { title?: string; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; }

export function PageWrapper({ title, subtitle, actions, children, className }: Props) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduce ? 0 : 0.2 }}
      className={cn('grid gap-6', className)}
    >
      {(title || actions) && (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="grid gap-1">
            {title && <h1 className="font-display text-3xl font-extrabold sm:text-4xl">{title}</h1>}
            {subtitle && <p className="text-muted">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </motion.div>
  );
}
