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
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://apis.google.com https://www.gstatic.com https://www.googletagmanager.com https://www.google-analytics.com https://firebasestorage.googleapis.com https://*.firebaseio.com https://*.googleapis.com https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/ data: blob:;",
      // Allow inline styles for UI libraries, Google Fonts
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://www.gstatic.com;",
      // Allow images from self, Firebase, barcodeapi, data, blob, and Google (for reCAPTCHA badge)
      "img-src 'self' data: blob: https://firebasestorage.googleapis.com https://barcodeapi.org https://www.google.com https://www.gstatic.com;",
      // Allow fonts from self and Google Fonts
      "font-src 'self' https://fonts.gstatic.com data:;",
      // Allow connections to self, Google APIs, Firebase, websockets, data, blob, and reCAPTCHA
      "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com https://firebasestorage.googleapis.com https://www.googleapis.com https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/ data: blob:;",
      // Allow frames for Google sign-in and Firebase Auth
      "frame-src 'self' https://apis.google.com https://*.firebaseapp.com https://www.google.com/recaptcha/;",
      // Allow object, base-uri, form-action for self only
      "object-src 'none'; base-uri 'self'; form-action 'self';",
      // Allow workers and child-src for blob/data (PDF, WebAssembly)
      "worker-src 'self' blob: data:; child-src 'self' blob: data;"
    ].join(' '),
  },
  {
    key: 'Cache-Control',
    value: 'public, max-age=3600, must-revalidate',
  },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), magnetometer=(), gyroscope=()',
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
