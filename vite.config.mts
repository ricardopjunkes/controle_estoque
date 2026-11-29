import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, process.cwd(), '');
    const proxy = { '/api': { target: env.API_PROXY_TARGET || 'http://127.0.0.1:3000' } };
    return {
        root: 'frontend',
        plugins: [react(), tailwind()],
        server: { host: '127.0.0.1', proxy },
        preview: { host: '127.0.0.1', proxy }
    };
});
