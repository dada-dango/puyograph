import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// ブラウザはデータを「localhost:番号」ごとに分けて保存するため、番号は固定する（requirements.md 6.5）
// base を './' にして、GitHub Pages の https://dada-dango.github.io/puyograph/ の下でも動くようにする
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { port: 5173, strictPort: true },
  test: { include: ['src/**/*.test.ts'] },
});
