import type { NextConfig } from 'next';

// The finished app is plain files that PHP hosting can serve. In development, API calls go to `php -S`.
const config: NextConfig = process.env.NODE_ENV === 'production'
  ? { output: 'export' }
  : {
      skipTrailingSlashRedirect: true,
      rewrites: async () => [{ source: '/api/', destination: 'http://127.0.0.1:8080/api/' }],
    };

export default config;
