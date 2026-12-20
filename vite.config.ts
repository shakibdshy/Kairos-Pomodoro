import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const host = process.env.TAURI_DEV_HOST;
const e2e = process.env.E2E === "true";

const e2eTauriAliases = e2e
  ? {
      "@tauri-apps/plugin-sql": fileURLToPath(
        new URL("./e2e/mocks/db-mock.ts", import.meta.url),
      ),
      "@tauri-apps/api/core": fileURLToPath(
        new URL("./e2e/mocks/api-mock.ts", import.meta.url),
      ),
      "@tauri-apps/api/event": fileURLToPath(
        new URL("./e2e/mocks/event-mock.ts", import.meta.url),
      ),
      // Focus Mode is in-app only; the mock records any OS fullscreen request
      // so specs can assert the window is never taken fullscreen.
      "@tauri-apps/api/window": fileURLToPath(
        new URL("./e2e/mocks/window-mock.ts", import.meta.url),
      ),
      "@tauri-apps/plugin-notification": fileURLToPath(
        new URL("./e2e/mocks/notification-plugin-mock.ts", import.meta.url),
      ),
      "@tauri-apps/plugin-opener": fileURLToPath(
        new URL("./e2e/mocks/opener-mock.ts", import.meta.url),
      ),
    }
  : {};

export default defineConfig(async () => ({
  plugins: [
    react(),
    tailwindcss(),
    ...(e2e
      ? [
          {
            name: "e2e-tauri-internals",
            transformIndexHtml() {
              return [
                {
                  tag: "script",
                  children:
                    "window.__TAURI_INTERNALS__ = window.__TAURI_INTERNALS__ || {};",
                  injectTo: "head-prepend" as const,
                },
              ];
            },
          },
        ]
      : []),
  ],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      ...e2eTauriAliases,
    },
  },
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
}));
