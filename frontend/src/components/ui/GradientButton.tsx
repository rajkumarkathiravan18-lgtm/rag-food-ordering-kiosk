import { motion, useReducedMotion, type HTMLMotionProps } from 'framer-motion';
import { cn } from '../../lib/utils';

interface Props extends HTMLMotionProps<'button'> { variant?: 'primary' | 'ink' | 'ghost' | 'danger'; size?: 'sm' | 'md'; }

const VARIANTS = {
  primary: 'bg-gradient-to-r from-saffron to-saffron/85 text-saffron-ink shadow-sm hover:shadow-md',
  ink: 'bg-ink text-bg',
  ghost: 'border-[1.5px] border-line bg-transparent text-ink',
  danger: 'border-[1.5px] border-chili/50 bg-transparent text-chili',
};

export function GradientButton({ className, variant = 'primary', size = 'md', type = 'button', children, ...rest }: Props) {
  const reduce = useReducedMotion();
  return (
    <motion.button
      type={type}
      whileHover={reduce ? undefined : { y: -1 }}
      whileTap={reduce ? undefined : { scale: 0.98 }}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-[14px] font-bold disabled:cursor-not-allowed disabled:opacity-50',
        size === 'md' ? 'min-h-[2.9rem] px-5' : 'min-h-[2.4rem] px-3.5 text-sm',
        VARIANTS[variant],
        className,
      )}
      {...rest}
    >
      {children}
    </motion.button>
  );
}
