/**
 * SovereignGuard frontend
 *
 * Browser:
 *   /api/*
 *
 * Next.js internally proxies:
 *   /api/*
 *       ↓
 *   Python backend :8001
 */

const API = process.env.SG_API_URL || "http://127.0.0.1:8001";

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,

  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${API}/api/:path*`,
      },
    ];
  },
};

module.exports = nextConfig;