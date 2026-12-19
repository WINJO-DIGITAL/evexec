// Builds the chat booking (src/chat-booking) into one file for the homepage:
// public/js/chat-booking.js. The source uses the React API; Preact runs it
// (react → preact/compat) so the homepage carries ~15 KB instead of ~60 KB.
// Run: npm run build:chat   (the built file is committed, like tw.min.css)
import { build } from 'esbuild';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

await build({
  entryPoints: ['src/chat-booking/main.tsx'],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['es2019', 'safari13'],
  outfile: 'public/js/chat-booking.js',
  jsx: 'automatic',
  jsxImportSource: 'preact',
  alias: {
    react: 'preact/compat',
    'react-dom': 'preact/compat',
    'react-dom/client': 'preact/compat/client',
    'react/jsx-runtime': 'preact/jsx-runtime',
  },
  legalComments: 'none',
  charset: 'utf8',
  // preact/compat says it has no side effects, but its React event handling
  // (onChange on inputs) is set up when it loads: keep it.
  ignoreAnnotations: true,
  logLevel: 'info',
});
