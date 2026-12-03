import type { WalletType } from '@/lib/types'

export type DebtType = 'lent' | 'borrowed'
export type DebtStatus = 'open' | 'partial' | 'settled'

export interface Debt {
  id: string
  user_id: string
  type: DebtType
  person_name: string
  amount: number
  currency: 'IQD' | 'USD'
  note: string | null
  status: DebtStatus
  /** in the debt's own currency */
  amount_paid: number
  created_at: string
  settled_at: string | null
}

export interface DebtPayment {
  id: string
  debt_id: string
  user_id: string
  amount: number
  currency: 'IQD' | 'USD'
  wallet_id: string | null
  note: string | null
  paid_at: string
  /** what this payment took off the debt, in the debt's currency */
  amount_in_debt_currency: number
  /** type of the wallet used (null = no wallet / wallet deleted) */
  wallet_type: WalletType | null
}

/** A wallet as offered in the payment modal */
export interface DebtWallet {
  id: string
  wallet_type: WalletType
  currency: 'IQD' | 'USD'
  balance: number
  /** Arabic label (translated with t()) */
  label: string
}
