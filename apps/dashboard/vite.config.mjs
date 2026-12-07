import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const daemonOrigin = `http://127.0.0.1:${process.env.DEVIN_PORT ?? 4780}`;

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: "127.0.0.1",
    proxy: {
      "/api": {
        target: daemonOrigin,
        changeOrigin: true,
        configure(proxy) {
          proxy.on("proxyReq", (forward, incoming) => {
            if (incoming.headers.origin === `http://${incoming.headers.host}`) {
              forward.setHeader("Origin", daemonOrigin);
            }
          });
        },
      },
    },
  },
});
