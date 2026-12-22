import type { NextConfig } from 'next';
import { parseWebEnvironment } from './src/config/environment';

parseWebEnvironment(process.env);

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  sassOptions: {
    quietDeps: true,
    silenceDeprecations: ['import', 'global-builtin', 'if-function', 'color-functions'],
  },
  transpilePackages: ['@helpflow/shared'],
};

export default nextConfig;
