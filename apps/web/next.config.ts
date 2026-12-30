import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants';

const nextConfig: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  reactStrictMode: true,
  output: 'standalone',
  async redirects() {
    return [
      {
        source: '/:path((?!api(?:/|$)|admin(?:/|$)|_next(?:/|$)).*)',
        has: [{ type: 'host', value: 'dien-lanh-minh-nhat\\.vercel\\.app' }],
        destination: 'https://dienlanhminhnhat.com/:path',
        permanent: true,
      },
      { source: '/services/thao-lap-may-lanh', destination: '/services/thao-di-doi-may-lanh', permanent: true },
    ];
  },
  async rewrites() {
    // Browsers use the website origin, including when opened from a phone on LAN.
    const apiUrl = (process.env.API_INTERNAL_URL || 'http://127.0.0.1:4000/api').replace(/\/$/, '');
    return [{ source: '/api/:path*', destination: `${apiUrl}/:path*` }];
  },
  images: {
    formats: ['image/avif', 'image/webp'],
    deviceSizes: [640, 750, 828, 960, 1080, 1200, 1440, 1600, 1920, 2048, 2560, 3840],
    imageSizes: [16, 32, 48, 64, 96, 128, 160, 192, 256, 320, 384, 480, 560],
    qualities: [75, 82, 92, 95],
    localPatterns: [
      { pathname: '/**', search: '' },
      { pathname: '/images/redesign/**', search: '?v=20261015-realism' },
    ],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**',
      },
    ],
  },
  async headers() {
    return [
      {
        source: '/models/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
          },
          { key: 'X-DNS-Prefetch-Control', value: 'on' },
        ],
      },
    ];
  },
};

const configForPhase = (phase: string): NextConfig => ({
  ...nextConfig,
  // Production builds must not overwrite the running development server's chunks.
  distDir: process.env.UI_AUDIT_DIST_DIR || (phase === PHASE_DEVELOPMENT_SERVER ? '.next-dev' : '.next'),
});

export default configForPhase;
