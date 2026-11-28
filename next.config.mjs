const isDev = process.env.NODE_ENV !== 'production'

// Browser connections: the Supabase REST/Auth API and its Realtime websocket.
// (The gold price API is fetched server-side, so it is not listed here.)
function supabaseOrigins() {
  try {
    const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '')
    return [url.origin, `wss://${url.host}`]
  } catch {
    return []
  }
}

const csp = [
  "default-src 'self'",
  // Next.js 14 injects inline bootstrap scripts (no nonce set up), so
  // 'unsafe-inline' is required; 'unsafe-eval' only for the dev server (HMR).
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
  `connect-src 'self' ${supabaseOrigins().join(' ')}${isDev ? ' ws:' : ''}`.trim(),
  // Inline style attributes are used throughout the UI
  "style-src 'self' 'unsafe-inline'",
  // Fonts are self-hosted by next/font and @fontsource
  "font-src 'self' data:",
  "img-src 'self' data: blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ')

/** @type {import('next').NextConfig} */
const nextConfig = {
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Frame-Options',           value: 'DENY' },
          { key: 'X-Content-Type-Options',    value: 'nosniff' },
          { key: 'Referrer-Policy',           value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy',        value: 'camera=(), microphone=(), geolocation=()' },
          { key: 'X-DNS-Prefetch-Control',    value: 'on' },
          // No `preload`: that submits the domain to browser preload lists, a
          // commitment that is hard to undo. Add it once a custom domain is final.
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
          { key: 'Content-Security-Policy',   value: csp },
        ],
      },
    ]
  },
}

export default nextConfig
