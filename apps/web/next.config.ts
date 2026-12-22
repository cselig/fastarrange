import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  serverExternalPackages: ['pdfkit', 'svg-to-pdfkit', 'verovio'],
};

export default nextConfig;
