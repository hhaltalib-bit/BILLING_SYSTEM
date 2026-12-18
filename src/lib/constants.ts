import type { WalletType } from './types'

// Wallet display metadata
export const WALLET_META: Record<WalletType, { label_ar: string; label_en: string; currency: 'IQD' | 'USD'; color: string }> = {
  cash_iqd:    { label_ar: 'النقد (د.ع)',   label_en: 'Cash IQD',    currency: 'IQD', color: '#3b82f6' },
  cash_usd:    { label_ar: 'النقد ($)',      label_en: 'Cash USD',    currency: 'USD', color: '#10b981' },
  savings_iqd: { label_ar: 'المدخرات (د.ع)', label_en: 'Savings IQD', currency: 'IQD', color: '#8b5cf6' },
  savings_usd: { label_ar: 'المدخرات ($)',   label_en: 'Savings USD', currency: 'USD', color: '#f59e0b' },
}

// App navigation routes
export const ROUTES = {
  login:        '/login',
  dashboard:    '/dashboard',
  transactions: '/transactions',
  analytics:    '/analytics',
  budget:       '/budget',
  goals:        '/goals',
  recurring:    '/recurring',
  gold:         '/gold',
  activity:     '/activity',
  debts:        '/debts',
  settings:     '/settings',
  admin:        '/admin',
} as const

// Gold constants
export const GOLD_TROY_OZ_TO_GRAMS = 31.1035
export const GOLD_MITHQAL_TO_GRAMS = 4.68

// Default system values
export const DEFAULT_USD_TO_IQD         = 1310
export const DEFAULT_GOLD_LOCAL_PREMIUM = 21.0

/** A salary paid on or after this day of month N belongs to month N+1's budget.
 *  Keep in sync with public.budget_month_for() (migration 005). */
export const SALARY_CUTOFF_DAY = 25

/** Max transactions loaded for the list, its filters and the global search. */
export const TRANSACTION_FETCH_LIMIT = 500

/** Max transactions loaded for one selection of the Transactions page's Period filter. */
export const PERIOD_FETCH_CAP = 5_000

/** How long a deleted transaction can be restored (deleted_transactions.expires_at, migration 010). */
export const UNDO_TIMEOUT_MINUTES = 5

// Wallets: display order and the Arabic names used on the dashboard and in
// the transaction form (translation keys in src/lib/i18n.ts).
export const WALLET_ORDER: WalletType[] = ['cash_iqd', 'cash_usd', 'savings_iqd', 'savings_usd']

export const WALLET_LABELS_AR: Record<WalletType, string> = {
  cash_iqd:    'النقد الديناري',
  cash_usd:    'النقد الدولاري',
  savings_iqd: 'الادخار بالدينار',
  savings_usd: 'الادخار بالدولار',
}
