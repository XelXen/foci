import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

export default tseslint.config(
  { ignores: ['**/dist/**', '**/node_modules/**', 'target/**', 'ui/src/bridge/bindings.ts', 'apps/**', 'bench/**', 'site/app/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['ui/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: { ...reactHooks.configs.recommended.rules },
  },
  {
    // Plain modules, served as they are. The scripts photograph the page, so they speak of the browser, too.
    files: ['site/**/*.js', 'scripts/**/*.mjs'],
    languageOptions: { globals: Object.fromEntries(['document', 'window', 'navigator', 'location', 'matchMedia', 'addEventListener', 'requestAnimationFrame', 'performance', 'setTimeout', 'clearTimeout', 'getComputedStyle', 'setInterval', 'clearInterval', 'innerWidth', 'innerHeight', 'scrollY', 'scrollTo', 'devicePixelRatio', 'ResizeObserver', 'MouseEvent', 'Path2D', 'fetch', 'Response', 'DecompressionStream', 'TextDecoder', 'createImageBitmap', 'console', 'process', 'URL', 'Buffer'].map((name) => [name, 'readonly'])) },
  },
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
);
