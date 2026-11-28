import type { Metadata, Viewport } from 'next'
import { Inter, Noto_Sans_Arabic } from 'next/font/google'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/600.css'
import './globals.css'

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter',
})

const notoSansArabic = Noto_Sans_Arabic({
  subsets: ['arabic'],
  display: 'swap',
  variable: '--font-arabic',
  weight: ['400', '500', '600', '700'],
})

export const metadata: Metadata = {
  title: 'Finova',
  description: 'Personal Finance Management',
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // no maximumScale: users must be able to pinch-zoom (WCAG 1.4.4)
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" data-theme="dark" className={`${inter.variable} ${notoSansArabic.variable}`}>
      <body>
        {children}
      </body>
    </html>
  )
}
