import { forwardRef, useId, type InputHTMLAttributes } from 'react';
import { cn } from '../../lib/utils';

interface Props extends InputHTMLAttributes<HTMLInputElement> { label: string; error?: string; hint?: string; }

export const AnimatedInput = forwardRef<HTMLInputElement, Props>(function AnimatedInput({ label, error, hint, className, id, ...rest }, ref) {
  const auto = useId();
  const inputId = id ?? auto;
  const msgId = `${inputId}-msg`;
  return (
    <div className="field">
      <label htmlFor={inputId}>{label}</label>
      <input
        ref={ref}
        id={inputId}
        className={cn('input transition-[border-color,box-shadow] duration-150 focus:shadow-[0_0_0_4px_rgb(var(--saffron)/0.18)]', error && '!border-chili', className)}
        aria-invalid={!!error}
        aria-describedby={error || hint ? msgId : undefined}
        {...rest}
      />
      {(error || hint) && <span id={msgId} className={error ? 'err' : 'hint'}>{error ?? hint}</span>}
    </div>
  );
});
