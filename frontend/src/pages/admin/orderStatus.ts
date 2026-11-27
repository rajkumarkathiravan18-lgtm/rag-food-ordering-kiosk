import type { OrderStatus } from '../../types';

export const NEXT_STATUS: Partial<Record<OrderStatus, OrderStatus>> = { new: 'preparing', preparing: 'ready', ready: 'collected' };
export const ADVANCE_LABEL: Partial<Record<OrderStatus, string>> = { new: 'Start preparing', preparing: 'Mark ready', ready: 'Collected' };
export const STATUS_LABEL: Record<OrderStatus, string> = { new: 'New', preparing: 'Preparing', ready: 'Ready', collected: 'Collected', cancelled: 'Cancelled' };
export const canCancel = (s: OrderStatus): boolean => s !== 'collected' && s !== 'cancelled';
