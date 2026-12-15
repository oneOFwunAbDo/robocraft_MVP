import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import viteReact from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Under WSL, a repo on a Windows drive (/mnt/c, /mnt/e…) sends no file-change events: poll instead.
const onWindowsDrive = /^\/mnt\/[a-z]\//.test(process.cwd());

// SPA mode: the web app is a client of the core API and has no server logic of its own.
export default defineConfig({
  plugins: [tanstackStart({ spa: { enabled: true } }), viteReact(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    port: 5173,
    strictPort: true,
    // Reached from the phone through the Cloudflare "friday" tunnel.
    allowedHosts: ['friday.siglag.com'],
    ...(onWindowsDrive ? { watch: { usePolling: true, interval: 500 } } : {}),
  },
});
