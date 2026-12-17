import type { NextConfig } from 'next';

const config: NextConfig = {
  serverExternalPackages: ['cheerio', '@libsql/client', 'libsql'],
};
export default config;
