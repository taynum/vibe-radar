import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      // our app calls /vv/api/..., Vite forwards it to vibe/vibe server-side
      "/vv": {
        target: "https://testnet.vibevibe.fun",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/vv/, ""),
      },
    },
  },
});