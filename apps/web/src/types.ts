import type { ACCOUNT_ICONS, CATEGORY_ICONS } from '../../../packages/domain/category-icons.js';

export type Currency = 'ARS' | 'USD' | 'USDT';
export type Kind = 'INCOME' | 'EXPENSE';
export type MovementKind = Kind | 'TRANSFER';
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
export type AccountIcon = typeof ACCOUNT_ICONS[number];
export interface Account {
  id: string;
  name: string;
  currency: Currency;
  kind: AccountKind;
  openingMinor: number;
  icon: AccountIcon;
}
export interface AccountBalance extends Account { balance: string; reserved: string; available: string }
export type CategoryIcon = typeof CATEGORY_ICONS[number];
export interface Category { id: string; name: string; kind: Kind; icon: CategoryIcon }
export interface MovementInput {
  kind: MovementKind;
  accountId: string;
  destinationAccountId?: string;
  categoryId: string | null;
  amountMinor: number;
  description: string;
  date: string;
}
export interface Movement extends MovementInput { id: string; currency: Currency; plannedPaymentId?: string }
export interface Dashboard {
  balance: string;
  reserved: string;
  available: string;
  income: string;
  expense: string;
  plannedPaid: string;
  accounts: AccountBalance[];
  incomeByCategory: Dashboard['expensesByCategory'];
  expensesByCategory: { categoryId: string | null; amount: string; count: number }[];
  recent: Movement[];
}
export interface Cursor { id: string; date: string }
export interface MovementPage { items: Movement[]; next: Cursor | null }
export interface SessionInfo { id: string; createdAt: string; current: boolean }

export type PlanningStatus = 'PENDING' | 'OVERDUE' | 'PAID' | 'CANCELLED';
export interface PaymentReservation { accountId: string; amountMinor: number; transferId?: string | null }
export interface PlannedPayment {
  id: string;
  name: string;
  description: string;
  currency: Currency;
  totalMinor: number;
  shareMinor: number;
  paidMinor: number;
  reservation?: PaymentReservation;
  shared: boolean;
  splitMode?: 'EQUAL' | 'CUSTOM';
  otherMinor?: number;
  payWith: string;
  dueDate: string;
  reminderDays: number;
  paidDate?: string;
  otherPaidDate?: string;
  otherPaidMinor?: number;
  status: PlanningStatus;
  alert: boolean;
  invitation?: PlanningInvitation;
  cardId?: string;
  statementMonth?: string;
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
  sent: (PlanningInvitation & { id: string; paymentId: string; name: string; dueDate: string; currency: Currency })[];
  invitations: IncomingInvitation[];
  accepted: (IncomingInvitation & {
    description: string;
    totalMinor: number;
    shareMinor: number;
    ownerStatus: 'PENDING' | 'PAID' | 'CANCELLED';
    ownerPaidDate?: string;
    ownerPaidMinor: number;
    otherPaidDate?: string;
    otherPaidMinor?: number;
    otherLedgerPaidMinor: number;
    reservation?: PaymentReservation;
  })[];
}


export interface CreditCard {
  id: string;
  name: string;
  description: string;
  issuer: string;
  lastFour: string;
  currency: Currency;
  closingDay: number;
  dueDay: number;
}
export interface CreditCardWithStatement extends CreditCard { statement: PlannedPayment | null }

export type PaymentReceipt = Pick<Movement, 'id' | 'date' | 'amountMinor' | 'accountId' | 'categoryId'>;
