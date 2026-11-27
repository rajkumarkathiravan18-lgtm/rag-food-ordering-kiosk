import { cn } from '../../lib/utils';

interface Props { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean; }

export function Switch({ checked, onChange, label, disabled }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn('relative inline-flex h-7 w-12 flex-none items-center rounded-full border-[1.5px] transition-colors disabled:opacity-50',
        checked ? 'border-leaf bg-leaf' : 'border-line bg-sunk')}
    >
      <span className={cn('inline-block h-5 w-5 rounded-full bg-surface shadow transition-transform', checked ? 'translate-x-[22px]' : 'translate-x-[3px]')} />
    </button>
  );
}
