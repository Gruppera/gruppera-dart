import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
  root: "web",
  plugins: [react()],
  resolve: { alias: { "@core": fileURLToPath(new URL("./core", import.meta.url)) } },
  build: { outDir: "../dist", emptyOutDir: true },
  server: {
    host: true,
    proxy: { "/api": { target: "http://localhost:3001" } },
  },
});
