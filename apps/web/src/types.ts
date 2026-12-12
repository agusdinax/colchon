import type { CATEGORY_ICONS } from '../../../packages/domain/category-icons.js';

export type Currency = 'ARS' | 'USD' | 'USDT';
export type Kind = 'INCOME' | 'EXPENSE';
export type ThemeMode = 'system' | 'light' | 'dark';
export type AccountKind = 'CASH' | 'BANK' | 'WALLET' | 'OTHER';
export interface User {
  id: string;
  name: string;
  email: string;
  currency: Currency;
  theme: ThemeMode;
  timeZone: string;
}
export interface Profile { user: User; space: { name: string } }
export interface Account {
  id: string;
  name: string;
  currency: Currency;
  kind: AccountKind;
  openingMinor: number;
}
export type CategoryIcon = typeof CATEGORY_ICONS[number];
export interface Category { id: string; name: string; kind: Kind; icon: CategoryIcon }
export interface MovementInput {
  kind: Kind;
  accountId: string;
  categoryId: string;
  amountMinor: number;
  description: string;
  date: string;
}
export interface Movement extends MovementInput { id: string; currency: Currency; plannedPaymentId?: string }
export interface Dashboard {
  balance: string;
  income: string;
  expense: string;
  accounts: (Account & { balance: string })[];
  recent: Movement[];
}
export interface Cursor { id: string; date: string }
export interface MovementPage { items: Movement[]; next: Cursor | null }
export interface SessionInfo { id: string; createdAt: string; current: boolean }

export type PlanningStatus = 'PENDING' | 'OVERDUE' | 'PAID' | 'CANCELLED';
export interface PlannedPayment {
  id: string;
  name: string;
  description: string;
  currency: Currency;
  totalMinor: number;
  shareMinor: number;
  shared: boolean;
  splitMode?: 'EQUAL' | 'CUSTOM';
  otherMinor?: number;
  payWith: string;
  dueDate: string;
  reminderDays: number;
  paidDate?: string;
  otherPaidDate?: string;
  status: PlanningStatus;
  alert: boolean;
  invitation?: PlanningInvitation;
}
export interface PlanningAlerts { items: PlannedPayment[]; total: number }

export type InvitationState = 'INVITED' | 'ACCEPTED' | 'DECLINED';
export interface PlanningInvitation {
  recipientEmail: string;
  state: InvitationState;
}
export interface IncomingInvitation {
  id: string;
  senderName: string;
  name: string;
  dueDate: string;
  currency: Currency;
}
export interface SharedPlanning {
  invitations: IncomingInvitation[];
  accepted: (IncomingInvitation & {
    description: string;
    totalMinor: number;
    shareMinor: number;
    ownerStatus: 'PENDING' | 'PAID' | 'CANCELLED';
    ownerPaidDate?: string;
    otherPaidDate?: string;
  })[];
}

export interface PlannedMonth { month: string; currencies: Currency[] }
