import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

export default defineConfig(({ command, mode }) => {
  if (command === 'build' && mode === 'production' && process.env.VERCEL_ENV !== 'preview') {
    const configured = loadEnv(mode, process.cwd());
    // Vercel's saved Secret names can't be renamed. Map only the browser project keys.
    const projectKeys = {
      VITE_GA_MEASUREMENT_ID: /^G-[A-Z0-9]+$/.test(process.env.GA_MEASUREMENT_ID?.trim() || '')
        ? process.env.GA_MEASUREMENT_ID.trim() : undefined,
      VITE_MIXPANEL_TOKEN: process.env.MIXPANELTOKEN,
      VITE_AMPLITUDE_API_KEY: process.env.AMPLITUDE_API_KEY,
      VITE_POSTHOG_KEY: process.env.POSTHOG_KEY?.startsWith('phc_') ? process.env.POSTHOG_KEY : undefined
    };
    for (const [name, value] of Object.entries(projectKeys)) {
      if (!configured[name] && value) process.env[name] = value;
    }
  }

  return {
    plugins: [react()],
    build: {
      rollupOptions: {
        input: {
          main: fileURLToPath(new URL('./index.html', import.meta.url)),
          counterPos: fileURLToPath(new URL('./counter-pos.html', import.meta.url))
        }
      }
    },
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: 'http://localhost:5001',
          changeOrigin: true
        }
      }
    }
  };
});
