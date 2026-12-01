import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5173,
  },
  build: {
    target: "es2022",
    // The engine lives in public/ so it is copied verbatim; keep assets readable.
    assetsInlineLimit: 4096,
  },
});
