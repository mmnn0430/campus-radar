import type { NextConfig } from 'next';

const config: NextConfig = {
  serverExternalPackages: ['cheerio', '@libsql/client', 'libsql'],
  // The contests by national bodies used to have a page of their own.
  redirects: async () => [{ source: '/majors', destination: '/?org=all#org', permanent: false }],
};
export default config;
