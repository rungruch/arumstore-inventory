import type { NextConfig } from "next";
import { securityHeaders, imageRemotePatterns } from "./config/security";

const nextConfig: NextConfig = {
  eslint: {
    // Warning: This allows production builds with ESLint errors.
    ignoreDuringBuilds: true,
  },
  images: {
    remotePatterns: imageRemotePatterns,
  },
  // Security headers for employee-only site
  async headers() {
    return [
      {
        // Apply security headers to all routes
        source: '/(.*)',
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
