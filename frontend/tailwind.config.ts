import type { Config } from 'tailwindcss';

const token = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: ['class', '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        bg: token('bg'),
        surface: token('surface'),
        sunk: token('sunk'),
        ink: token('ink'),
        muted: token('muted'),
        line: token('line'),
        saffron: { DEFAULT: token('saffron'), soft: token('saffron-soft'), ink: token('saffron-ink') },
        chili: token('chili'),
        leaf: { DEFAULT: token('leaf'), soft: token('leaf-soft') },
      },
      fontFamily: {
        display: ['"Bricolage Grotesque"', '"Arial Black"', 'system-ui', 'sans-serif'],
        body: ['"DM Sans"', 'system-ui', '-apple-system', '"Segoe UI"', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'Menlo', 'monospace'],
      },
      borderRadius: { kiosk: '16px' },
      minHeight: { tap: '3.25rem' },
      maxWidth: { wrap: '1120px' },
    },
  },
  plugins: [],
} satisfies Config;
