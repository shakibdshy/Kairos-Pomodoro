// Mock for @tauri-apps/api/core — all exports are no-ops in browser tests.
// invoke() records every call on window.__TAURI_INVOKES__ so specs can assert
// that native commands (e.g. plugin:opener|open_url) were issued.
export async function invoke(cmd: string, args?: Record<string, unknown>) {
  const holder = window as unknown as Record<string, unknown>;
  const log = Array.isArray(holder.__TAURI_INVOKES__)
    ? (holder.__TAURI_INVOKES__ as unknown[])
    : [];
  log.push({ cmd, args });
  holder.__TAURI_INVOKES__ = log;
  return null;
}

export async function addPluginListener(
  _plugin: string,
  _event: string,
  _handler: (data: unknown) => void,
) {
  return () => {};
}

export async function convertFileSrc(_filePath: string) {
  return "";
}

export class Resource {
  rid = 0;
  async close() {}
}

export class Channel {
  onmessage: ((message: unknown) => void) | null = null;
}
