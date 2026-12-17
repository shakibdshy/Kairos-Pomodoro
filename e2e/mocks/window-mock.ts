/**
 * Mock for `@tauri-apps/api/window`, used in the browser e2e environment.
 *
 * Focus Mode asks the window to go fullscreen; in a browser there is no window
 * to control, so this records the request on `window.__e2eFullscreen` instead.
 * That also lets specs assert on the recorded state rather than assuming it.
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
