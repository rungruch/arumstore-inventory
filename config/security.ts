// Security configuration for production (balanced for compatibility and safety)
export const securityHeaders = [
  {
    key: 'X-Robots-Tag',
    value: 'noindex, nofollow, noarchive, nosnippet, noimageindex, nocache',
  },
  {
    key: 'X-Content-Type-Options',
    value: 'nosniff',
  },
  {
    key: 'Referrer-Policy',
    value: 'strict-origin-when-cross-origin',
  },
  {
    key: 'X-XSS-Protection',
    value: '1; mode=block',
  },
  {
    key: 'Content-Security-Policy',
    value: [
      // Allow only trusted sources for scripts, styles, images, fonts, etc.
      "default-src 'self';",
      // Allow scripts from self, Google APIs, Firebase, and allow 'unsafe-eval' and 'unsafe-inline' for Next.js compatibility
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https:;",
      // Allow inline styles for UI libraries, Google Fonts
      "style-src 'self' 'unsafe-inline' https:;",
      // Allow images from self, Firebase, barcodeapi, data, blob, and Google (for reCAPTCHA badge)
      "img-src 'self' data: blob: https:;",
      // Allow fonts from self and Google Fonts
      "font-src 'self' data: https:;",
      // Allow connections to self, Google APIs, Firebase, websockets, data, blob, and reCAPTCHA
      "connect-src 'self' wss: https: data: blob:;",
      // Allow frames for Google sign-in and Firebase Auth
      "frame-src 'self' https:;",
      // Allow object, base-uri, form-action for self only
      "object-src 'none'; base-uri 'self'; form-action 'self';",
      // Allow workers and child-src for blob/data (PDF, WebAssembly)
      "worker-src 'self' blob: data:; child-src 'self' blob: data;"
    ].join(' '),
  },
  {
    key: 'Cache-Control',
    // Disable caching for internal tool to ensure users always see latest data
    // This prevents issues with stale inventory counts or old deployment versions
    value: 'no-store, no-cache, must-revalidate, proxy-revalidate',
  },
  {
    key: 'Permissions-Policy',
    value: 'camera=*, microphone=(), geolocation=(), payment=(), usb=(), magnetometer=(), gyroscope=()',
  },
];

export const imageRemotePatterns = [
  {
    protocol: "https" as const,
    hostname: "firebasestorage.googleapis.com",
  },
  {
    protocol: "https" as const,
    hostname: "barcodeapi.org",
  },
];
