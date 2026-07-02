import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The Stars mini-app stays same-origin via a proxy:
//   /service/* -> the telegram-stars-service Go backend (quote, packages, orders,
//   decrypt). It runs inside the cabinet wallet shell; the bridge talks to the
//   shell over postMessage (no /shell proxy needed).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5380,
    proxy: {
      "/service": {
        target: "http://localhost:4300",
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/service/, ""),
      },
    },
  },
});
