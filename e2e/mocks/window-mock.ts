/**
 * Mock for `@tauri-apps/api/window`, used in the browser e2e environment.
 *
 * Focus Mode is app-level UI only and must never ask the OS window to go
 * fullscreen. This mock records any such request on `window.__e2eFullscreen`
 * so specs can assert that Focus Mode stays purely in-app.
 */

type WindowApi = {
  setFullscreen: (active: boolean) => Promise<void>;
  isFullscreen: () => Promise<boolean>;
  onResized: (handler: (event: unknown) => void) => Promise<() => void>;
};

declare global {
  interface Window {
    __e2eFullscreen?: boolean;
  }
}

export function getCurrentWindow(): WindowApi {
  return {
    async setFullscreen(active: boolean) {
      window.__e2eFullscreen = active;
    },
    async isFullscreen() {
      return Boolean(window.__e2eFullscreen);
    },
    // No real resize events exist here; the focus-mode spec drives the state
    // through the store directly.
    async onResized() {
      return () => {};
    },
  };
}
