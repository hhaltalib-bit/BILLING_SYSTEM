'use client'
// Monthly PDF report, generated in the browser. Import it dynamically
// (`await import(...)`) — jsPDF is client-only and ~350 KB.
//
// jsPDF's built-in fonts have no Arabic glyphs, so Noto Sans Arabic (the app's
// UI font, OFL — public/fonts/NotoSansArabic-OFL.txt) is fetched on first use
// and embedded. It also covers Latin, digits and punctuation, so every string
// uses it. jsPDF shapes Arabic letters and applies the bidi algorithm itself.

import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { formatIQD, formatUSD, formatPercent, formatNumber } from '@/lib/utils'
import { WALLET_LABELS_AR } from '@/lib/constants'
import type { WalletType } from '@/lib/types'
import type { Transaction } from '@/types/transaction'

interface ExportOptions {
  transactions: Transaction[]
  /** display label, e.g. "November 2026" / "تشرين الثاني ٢٠٢٦" */
  month: string
  /** YYYY-MM — used for the file name */
  monthKey: string
  /** current IQD per 1 USD (system_settings) */
  usdToIqd: number
  userName?: string
  lang?: 'ar' | 'en'
  /** UI translator (Arabic key → current language) */
  t?: (s: string) => string
}

const FONT = 'NotoSansArabic'
const TYPE_LABEL = { income: 'دخل', expense: 'صرف', transfer: 'تحويل' } as const
const HEAD_FILL: [number, number, number] = [30, 30, 50]

let fontCache: Promise<{ regular: string; bold: string }> | null = null

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

function loadFonts() {
  fontCache ??= Promise.all(
    ['/fonts/NotoSansArabic-Regular.ttf', '/fonts/NotoSansArabic-Bold.ttf'].map(async (url) => {
      const res = await fetch(url)
      if (!res.ok) throw new Error(`font ${url}: ${res.status}`)
      return toBase64(await res.arrayBuffer())
    }),
  ).then(([regular, bold]) => ({ regular, bold }))
  fontCache.catch(() => { fontCache = null })   // allow a retry after a failed download
  return fontCache
}

export async function exportMonthlyPDF({
  transactions, month, monthKey, usdToIqd, userName, lang = 'ar', t = (s) => s,
}: ExportOptions) {
  const fonts = await loadFonts()
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  doc.addFileToVFS('NotoSansArabic-Regular.ttf', fonts.regular)
  doc.addFileToVFS('NotoSansArabic-Bold.ttf', fonts.bold)
  doc.addFont('NotoSansArabic-Regular.ttf', FONT, 'normal')
  doc.addFont('NotoSansArabic-Bold.ttf', FONT, 'bold')

  const rtl    = lang === 'ar'
  const pageW  = doc.internal.pageSize.getWidth()
  const pageH  = doc.internal.pageSize.getHeight()
  const margin = 14
  const x      = rtl ? pageW - margin : margin
  const align: 'right' | 'left' = rtl ? 'right' : 'left'
  const line   = (text: string, y: number, size: number, style: 'normal' | 'bold' = 'normal') => {
    doc.setFont(FONT, style)
    doc.setFontSize(size)
    doc.text(text, x, y, { align })
  }
  // RTL tables: columns run right-to-left, so reverse each row
  const dir = <T,>(cells: T[]) => (rtl ? [...cells].reverse() : cells)

  const toIQD  = (tx: Transaction) => (tx.currency === 'USD' ? tx.amount * usdToIqd : tx.amount)
  const iqd    = (n: number) => formatIQD(Math.round(n), lang)
  // Arabic USD: "١٢٠ دولار" — the UI's "US$" form mixes scripts and the bidi pass reverses it
  const money  = (tx: Transaction) => (tx.currency === 'IQD' ? formatIQD(tx.amount, lang)
                                     : rtl ? `${formatNumber(tx.amount, lang)} دولار` : formatUSD(tx.amount, lang))
  const wallet = (type: string | null) => (type ? t(WALLET_LABELS_AR[type as WalletType] ?? type) : '—')

  // ── Header ────────────────────────────────────────────────
  line(`Finova — ${t('التقرير الشهري')}`, 20, 18, 'bold')
  line(`${t('الفترة')}: ${month}`, 30, 12)
  let y = 38
  if (userName) { line(`${t('المستخدم')}: ${userName}`, y, 12); y += 8 }
  const generated = new Intl.DateTimeFormat(rtl ? 'ar-IQ' : 'en-GB', {
    year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Baghdad',
  }).format(new Date())
  line(`${t('تاريخ الإنشاء')}: ${generated}`, y, 12)
  y += 12

  // ── Summary (IQD; transfers between own wallets are not income/expense) ──
  const income  = transactions.filter((tx) => tx.type === 'income').reduce((s, tx) => s + toIQD(tx), 0)
  const expense = transactions.filter((tx) => tx.type === 'expense').reduce((s, tx) => s + toIQD(tx), 0)
  const net     = income - expense
  const saved   = income > 0 ? Math.round((net / income) * 100) : 0

  // One value per line: mixing brackets / "=" with Arabic lets the bidi
  // algorithm reorder the pieces, so keep each line "label: value".
  line(t('الملخص'), y, 13, 'bold'); y += 8
  line(`${t('إجمالي الدخل')}: ${iqd(income)}`, y, 11); y += 7
  line(`${t('إجمالي المصروف')}: ${iqd(expense)}`, y, 11); y += 7
  line(`${t('الصافي')}: ${iqd(net)}`, y, 11); y += 7
  line(`${t('نسبة الادخار')}: ${formatPercent(saved, lang, 0)}`, y, 11); y += 7
  if (transactions.some((tx) => tx.currency === 'USD')) {
    line(`${t('سعر صرف الدولار')}: ${formatIQD(usdToIqd, lang)}`, y, 9); y += 6
  }
  y += 6

  // autoTable's default textOptions (isInputVisual: false) make jsPDF's bidi
  // engine reverse Arabic after shaping — {} restores jsPDF's defaults, which
  // render correctly (same as doc.text above).
  const tableBase = {
    styles:       { font: FONT, fontStyle: 'normal' as const, halign: align, fontSize: 9, textOptions: {} },
    headStyles:   { font: FONT, fontStyle: 'bold' as const, halign: align, fillColor: HEAD_FILL },
    margin:       { left: margin, right: margin },
    rowPageBreak: 'avoid' as const,
  }

  // ── Expenses by category ──────────────────────────────────
  const byCategory: Record<string, number> = {}
  for (const tx of transactions) {
    if (tx.type !== 'expense') continue
    const name = tx.category_name ?? 'بدون فئة'
    byCategory[name] = (byCategory[name] ?? 0) + toIQD(tx)
  }
  const categoryRows = Object.entries(byCategory)
    .sort((a, b) => b[1] - a[1])
    .map(([name, total]) => dir([t(name), iqd(total), income > 0 ? formatPercent(Math.round((total / income) * 100), lang, 0) : '—']))

  if (categoryRows.length > 0) {
    line(t('المصروف حسب الفئة'), y, 13, 'bold')
    autoTable(doc, {
      ...tableBase,
      startY: y + 4,
      head: [dir([t('الفئة'), t('الإجمالي بالدينار'), t('من الدخل')])],
      body: categoryRows,
    })
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 12
  }

  // ── All transactions (oldest first) ───────────────────────
  if (y > pageH - 40) { doc.addPage(); y = 20 }
  line(t('كل الحركات'), y, 13, 'bold')

  const rows = [...transactions]
    .sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at))
    .map((tx) => dir([
      tx.date,   // YYYY-MM-DD: short, sortable, never wraps
      t(TYPE_LABEL[tx.type]),
      tx.note ? t(tx.note) : '—',
      tx.category_name ? t(tx.category_name) : '—',
      tx.type === 'transfer'
        ? `${wallet(tx.from_wallet_type)} ${rtl ? 'إلى' : 'to'} ${wallet(tx.to_wallet_type)}`   // the font has no arrow glyph
        : wallet(tx.type === 'income' ? tx.to_wallet_type : tx.from_wallet_type),
      money(tx),
    ]))

  const widths = [28, 18, 85, 40, 55, 43]   // date, type, note, category, wallet, amount — sums to page width − margins
  autoTable(doc, {
    ...tableBase,
    styles: { ...tableBase.styles, fontSize: 8 },
    startY: y + 4,
    head: [dir([t('التاريخ'), t('النوع'), t('الملاحظة'), t('الفئة'), t('المحفظة'), t('المبلغ')])],
    body: rows.length > 0 ? rows : [dir([t('لا توجد حركات في هذا الشهر'), '', '', '', '', ''])],
    columnStyles: Object.fromEntries(dir(widths).map((w, i) => [i, { cellWidth: w }])),
  })

  // ── Footer ────────────────────────────────────────────────
  const pageCount = doc.getNumberOfPages()
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i)
    doc.setFont(FONT, 'normal')
    doc.setFontSize(8)
    doc.text(`Finova — ${month} — ${t('صفحة')} ${formatNumber(i, lang)} / ${formatNumber(pageCount, lang)}`, x, pageH - 8, { align })
  }

  doc.save(`finova-report-${monthKey}.pdf`)
}
