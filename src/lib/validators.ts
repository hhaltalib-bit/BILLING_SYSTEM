// Runtime validation for Server Action inputs. Server Actions are public POST
// endpoints: their TypeScript parameter types are NOT enforced at runtime.
// Messages are Arabic UI strings (translated on the client by useT()).

import { z } from 'zod'

const MAX_AMOUNT = 999_999_999_999   // fits NUMERIC(15,2)
const isoDate    = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'تاريخ غير صالح')
const id         = z.string().uuid('معرّف غير صالح')
const amount     = z.number({ error: 'أدخل مبلغاً صحيحاً' })
  .positive('أدخل مبلغاً صحيحاً')
  .max(MAX_AMOUNT, 'المبلغ كبير جداً')
const currency   = z.enum(['IQD', 'USD'], { error: 'عملة غير صالحة' })
const optionalText = (max: number) =>
  z.string().max(max, 'النص طويل جداً').optional().nullable()

export const AddTransactionSchema = z.object({
  type:           z.enum(['income', 'expense', 'transfer'], { error: 'نوع غير صالح' }),
  amount,
  currency,
  from_wallet_id: id,
  to_wallet_id:   id.optional().nullable(),
  category_id:    id.optional().nullable(),
  note:           optionalText(500),
})

// Full edit. `wallet_id` is the selected wallet (income: the wallet money goes
// INTO; expense/transfer: the wallet it leaves). No exchange_rate from the
// client — the server decides it (a forged rate could mint money).
export const UpdateTransactionSchema = z.object({
  type:         z.enum(['income', 'expense', 'transfer'], { error: 'نوع غير صالح' }),
  amount,
  currency,
  wallet_id:    id,
  to_wallet_id: id.optional().nullable().or(z.literal('')),
  note:         optionalText(500),
  category_id:  id.optional().nullable().or(z.literal('')),
  date:         isoDate,
})

export const AddGoldPurchaseSchema = z.object({
  quantity_mithqal:   z.number({ error: 'أدخل الكمية' }).positive('أدخل الكمية').max(100_000, 'الكمية كبيرة جداً'),
  purchase_price_iqd: amount,              // total paid, IQD
  purchase_date:      isoDate,
  notes:              optionalText(500),
})

export const AddSavingsGoalSchema = z.object({
  name:          z.string().trim().min(1, 'أدخل اسم الهدف').max(100, 'الاسم طويل جداً'),
  target_amount: amount,
  currency,
  deadline:      isoDate.optional().nullable(),
})

export const AddToSavingsGoalSchema = z.object({
  goal_id: id,
  amount,
})

export const AddBudgetLimitSchema = z.object({
  category_id:  id,
  limit_amount: amount,
  currency,
  period:       z.enum(['monthly', 'weekly']),
})

export const WalletBalanceSchema = z.object({
  wallet_id: id,
  balance:   z.number({ error: 'رصيد غير صالح' }).min(-MAX_AMOUNT).max(MAX_AMOUNT, 'رصيد غير صالح'),
})

export const AddDebtSchema = z.object({
  type:        z.enum(['lent', 'borrowed'], { error: 'نوع غير صالح' }),
  person_name: z.string().trim().min(1, 'أدخل اسم الشخص').max(100, 'الاسم طويل جداً'),
  amount,
  currency,
  note:        optionalText(500),
})

export const AddDebtPaymentSchema = z.object({
  debt_id:   id,
  amount,
  currency,
  wallet_id: id.optional().nullable().or(z.literal('')),
  note:      optionalText(500),
})

/** First validation message, for the UI. */
export function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? 'بيانات غير صالحة'
}
