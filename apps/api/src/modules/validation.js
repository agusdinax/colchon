import { z } from 'zod';
import { ACCOUNT_ICONS, CATEGORY_ICONS } from '../../../../packages/domain/category-icons.js';
import { MAX_MINOR } from '../../../../packages/domain/money.js';

export const ID = z.string().regex(/^[a-f0-9]{24}$/);
export const optionalCategory = ID.nullable().default(null);
export const CURRENCY = z.enum(['ARS', 'USD', 'USDT']);
export const KIND = z.enum(['INCOME', 'EXPENSE']);
export const MOVEMENT_KIND = z.enum([...KIND.options, 'TRANSFER']);
export const MONTH = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/);
export const DATE = z.string().regex(/^20\d{2}-\d{2}-\d{2}$/).refine(value => {
  const parsed = new Date(value);
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
});
const name = z.string().trim().min(1).max(64);
export const PASSWORD = z.string().min(12).max(128);
export const credentials = z.strictObject({
  email: z.string().trim().toLowerCase().max(254).email(),
  password: PASSWORD,
});
export const register = credentials.extend({ name });
export const profile = z.strictObject({
  name, theme: z.enum(['system', 'light', 'dark']), currency: CURRENCY,
  timeZone: z.string().max(80).refine(value => {
    try { new Intl.DateTimeFormat('es-AR', { timeZone: value }); return true; }
    catch { return false; }
  }),
});
export const accountIcon = z.strictObject({ icon: z.enum(ACCOUNT_ICONS) });
export const account = accountIcon.extend({
  name, currency: CURRENCY, openingMinor: z.number().int().min(0).max(MAX_MINOR),
  kind: z.enum(['CASH', 'BANK', 'WALLET', 'OTHER']), icon: accountIcon.shape.icon.optional()
});
export const categoryIcon = z.strictObject({ icon: z.enum(CATEGORY_ICONS) });
export const category = categoryIcon.extend({ name, kind: KIND, icon: categoryIcon.shape.icon.optional() });
export const inviteEmail = z.string().trim().toLowerCase().max(254).email();
export const paymentSplitFields = {
  inviteEmail: inviteEmail.optional(),
  totalMinor: z.number().int().min(1).max(MAX_MINOR),
  shared: z.boolean(),
  payWith: z.string().trim().max(80),
  otherMinor: z.number().int().min(1).max(MAX_MINOR).optional(),
};
const ledgerMovement = z.strictObject({
  accountId: ID, categoryId: optionalCategory, kind: KIND, amountMinor: z.number().int().min(1).max(MAX_MINOR),
  date: DATE, description: z.string().trim().max(120),
}).refine(input => input.kind === 'EXPENSE' || input.categoryId !== null, { path: ['categoryId'] });
const transfer = z.strictObject({
  accountId: ID, destinationAccountId: ID, kind: z.literal('TRANSFER'),
  amountMinor: ledgerMovement.shape.amountMinor, date: DATE, description: ledgerMovement.shape.description,
}).refine(input => input.accountId !== input.destinationAccountId, { path: ['destinationAccountId'] });
export const movement = z.union([ledgerMovement, transfer]);
export const newMovement = z.union([
  ledgerMovement.safeExtend({ requestId: z.uuid() }),
  transfer.safeExtend({ requestId: z.uuid() }),
]);
