import type { NextConfig } from "next";
import { securityHeaders, imageRemotePatterns } from "./config/security";

const nextConfig: NextConfig = {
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
