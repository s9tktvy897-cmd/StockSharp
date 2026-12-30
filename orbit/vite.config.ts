import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vitest/config";
import { BRAND } from "./src/config/brand.ts";

export default defineConfig({
  plugins: [
    react(),
    {
      name: "brand",
      transformIndexHtml: (html) => html.replaceAll("%NAME%", BRAND.name).replaceAll("%DESCRIPTION%", BRAND.description),
    },
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: false,
      manifest: {
        name: BRAND.name,
        short_name: BRAND.name,
        description: BRAND.description,
        lang: "nl",
        start_url: "/",
        display: "standalone",
        background_color: "#000000",
        theme_color: "#000000",
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,woff2,png,svg}"],
        // Account data and prices are never kept by the service worker.
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
  server: { proxy: { "/api": "http://localhost:8888" } },
  build: {
    target: "es2023",
    // The libraries change rarely, so after an update of the app a browser only has to fetch the app itself.
    rolldownOptions: { output: { codeSplitting: { groups: [{ name: "charts", test: /node_modules[\\/](lightweight-charts|fancy-canvas)/ }, { name: "react", test: /node_modules[\\/](react|react-dom|scheduler|zustand|@tanstack)[\\/]/ }] } } },
  },
  test: { include: ["tests/unit/**/*.test.ts"] },
});
