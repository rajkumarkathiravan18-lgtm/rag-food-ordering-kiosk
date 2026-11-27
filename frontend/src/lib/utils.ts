import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/** ₹ formatting exactly like the prototype: "₹" + Math.round(n).toLocaleString("en-IN"). */
export const rs = (n: number): string => '₹' + Math.round(n).toLocaleString('en-IN');

export const plural = (n: number, word: string, many = `${word}s`): string => (n === 1 ? word : many);

export const todayISO = (d: Date = new Date()): string => {
  const z = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
};
