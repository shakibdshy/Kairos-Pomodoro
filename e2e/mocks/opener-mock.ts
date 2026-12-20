// Mock for @tauri-apps/plugin-opener — records opened URLs on
// window.__OPENER_URLS__ so specs can assert the app handed the right URL to
// the OS opener instead of navigating the webview away.
export async function openUrl(url: string, _openWith?: string) {
  const holder = window as unknown as Record<string, unknown>;
  const log = Array.isArray(holder.__OPENER_URLS__)
    ? (holder.__OPENER_URLS__ as string[])
    : [];
  log.push(url);
  holder.__OPENER_URLS__ = log;
}

export async function openPath(_path: string) {}

export async function revealItemInDir(_path: string) {}

export async function open(_path: string, _openWith?: string) {}
