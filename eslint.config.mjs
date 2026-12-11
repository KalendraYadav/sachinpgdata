import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

const config = [
  ...nextVitals,
  ...nextTs,
  { rules: { '@next/next/no-img-element': 'off' } },
  { ignores: ['.next/**', 'tests/e2e/**', 'node_modules/**', 'next-env.d.ts', 'scripts/**'] },
];
export default config;
