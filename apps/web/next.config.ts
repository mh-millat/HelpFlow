import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  sassOptions: {
    quietDeps: true,
    silenceDeprecations: ['import', 'global-builtin', 'if-function', 'color-functions'],
  },
  transpilePackages: ['@helpflow/shared'],
};

export default nextConfig;
