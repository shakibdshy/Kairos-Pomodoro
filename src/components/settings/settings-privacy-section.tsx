import { AlertTriangle, Download, ExternalLink } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { flushLiveTimerWrites } from "@/features/timer/live-timer-snapshot";
import { useTimerStore } from "@/features/timer/use-timer-store";
import { exportBackup } from "@/lib/backup";
import { WIPED_ITEM_LABELS, WIPED_TABLES } from "@/lib/data-wipe";
import { getDb } from "@/lib/db";
import { getPlatformCapabilities } from "@/lib/platform";
import { isTauri } from "@/lib/tauri";

/** The published, Android-inclusive privacy policy (#67). The Play listing
 *  links the same URL, so the in-app copy and the review-facing document
 *  cannot drift apart silently — a test keeps docs/privacy.md in sync. */
export const privacyPolicyUrl =
  "https://shakibdshy.github.io/Kairos-Pomodoro/privacy";

type ClearState =
  | { status: "idle" }
  | { status: "exporting" }
  | { status: "clearing" }
  | { status: "cleared" }
  | { status: "error"; failed: string[]; message?: string };

export function SettingsPrivacySection() {
  const [state, setState] = useState<ClearState>({ status: "idle" });
  const [confirming, setConfirming] = useState(false);
  const capabilities = getPlatformCapabilities();

  const handleOpenPrivacyPolicy = async () => {
    try {
      const { openUrl } = await import("@tauri-apps/plugin-opener");
      await openUrl(privacyPolicyUrl);
    } catch {
      // Browser dev mode / web build has no opener — fall back to a plain tab.
      window.open(privacyPolicyUrl, "_blank", "noopener");
    }
  };

  const wipe = async () => {
    if (!isTauri()) return;
    setState({ status: "clearing" });
    try {
      // Stop any live timer and drain its queued snapshot writes before the
      // delete. Otherwise a running worker or an in-flight snapshot write
      // could re-persist session/settings rows after the tables are cleared.
      useTimerStore.getState().reset();
      await flushLiveTimerWrites();

      const db = await getDb();

      // All tables are attempted even if one fails, so a single failure cannot
      // leave the rest of the user's data behind. Promise.all would stop at the
      // first rejection and report nothing about the deletes already in flight.
      const results = await Promise.allSettled(
        WIPED_TABLES.map((table) => db.execute(`DELETE FROM ${table}`)),
      );

      const failed = WIPED_TABLES.filter(
        (_, i) => results[i]?.status === "rejected",
      );
      if (failed.length > 0) {
        // Partial wipe: say so plainly rather than implying a clean slate.
        console.error("[Privacy] Failed to clear tables:", failed.join(", "));
        setState({ status: "error", failed: [...failed] });
        return;
      }
      setState({ status: "cleared" });
    } catch (err) {
      console.error("[Privacy] Clear all data failed:", err);
      setState({ status: "error", failed: ["database"] });
    }
  };

  /**
   * The default action: save a backup, then wipe. If the save dialog is
   * dismissed, nothing is deleted — the export is the point of this path.
   */
  const handleExportFirst = async () => {
    if (!isTauri()) return;
    setState({ status: "exporting" });
    const res = await exportBackup();
    if (!res.ok) {
      if (res.error === "Cancelled") {
        setState({ status: "idle" });
        return;
      }
      setState({
        status: "error",
        failed: [],
        message: res.error ?? "Backup failed.",
      });
      return;
    }
    setConfirming(false);
    await wipe();
  };

  const handleClearConfirmed = async () => {
    setConfirming(false);
    await wipe();
  };

  const busy = state.status === "exporting" || state.status === "clearing";

  return (
    <section>
      <h3 className="font-serif text-xl md:text-2xl text-sahara-text mb-6 md:mb-8">
        Privacy & Data
      </h3>
      <div className="bg-sahara-bg/50 border border-sahara-border/15 rounded-xl md:rounded-2xl p-4 md:p-6 space-y-4">
        <p className="text-sm text-sahara-text-secondary leading-relaxed">
          {capabilities.isAndroid
            ? "All your data is stored locally on this device using SQLite. Kairos does not collect, transmit, or share any data. There is no update check and no network requests are made on Android."
            : "All your data is stored locally on this device using SQLite. No data is sent to any external server; the only outbound request is the optional update check, which you can turn off in General → Updates."}
        </p>
        {capabilities.isAndroid && (
          <Button
            variant="outline"
            intent="sahara"
            size="sm"
            shape="rounded-xl"
            onClick={() => void handleOpenPrivacyPolicy()}
            className="gap-2 text-xs"
          >
            <ExternalLink className="size-3" />
            Read the Privacy Policy
          </Button>
        )}
        <div className="pt-4 border-t border-sahara-border/20 space-y-3">
          {state.status === "cleared" ? (
            <p className="text-xs font-semibold text-sahara-success uppercase tracking-wider">
              All data cleared successfully. Restart the app to start fresh.
            </p>
          ) : (
            <>
              {!confirming && (
                <Button
                  variant="outline"
                  intent="red"
                  size="sm"
                  shape="rounded-xl"
                  disabled={busy}
                  onClick={() => setConfirming(true)}
                  className="gap-2 text-xs"
                >
                  {state.status === "clearing" ? "Clearing…" : "Clear All Data"}
                </Button>
              )}

              {confirming && (
                <div className="space-y-3 bg-sahara-warning/10 border border-sahara-warning/30 rounded-lg p-3">
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="size-4 text-sahara-warning shrink-0 mt-1" />
                    <div className="flex-1 space-y-2">
                      <p className="text-sm text-sahara-text-secondary">
                        This will <strong>permanently delete</strong> everything
                        stored on this device, including your settings and
                        history.
                        {capabilities.hasFileBackup &&
                          " A backup is the only way to get it back."}
                      </p>
                      <ul className="list-disc pl-4 text-xs text-sahara-text-secondary space-y-1">
                        {WIPED_ITEM_LABELS.map((label) => (
                          <li key={label}>{label}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button
                      variant="ghost"
                      intent="default"
                      size="xs"
                      onClick={() => {
                        // Cancelling before anything has run leaves every row
                        // as it was; this path only closes the panel.
                        setConfirming(false);
                      }}
                    >
                      Cancel
                    </Button>
                    <Button
                      variant="solid"
                      intent="red"
                      size="xs"
                      autoFocus={!capabilities.hasFileBackup}
                      onClick={handleClearConfirmed}
                    >
                      Delete Everything
                    </Button>
                    {capabilities.hasFileBackup && (
                      <Button
                        variant="solid"
                        intent="sahara"
                        size="xs"
                        autoFocus
                        onClick={handleExportFirst}
                        className="gap-2"
                      >
                        <Download className="size-3" />
                        Export First, Then Clear
                      </Button>
                    )}
                  </div>
                </div>
              )}

              {state.status === "exporting" && (
                <p className="text-xs text-sahara-text-muted uppercase tracking-wider">
                  Preparing backup…
                </p>
              )}

              {state.status === "error" && (
                <div
                  role="alert"
                  className="text-xs font-semibold text-sahara-danger tracking-wide space-y-1"
                >
                  {state.failed.length > 0 ? (
                    <p className="uppercase">
                      Could not clear all data — failed:{" "}
                      {state.failed.join(", ")}. Some data may still be present.
                      Try again.
                    </p>
                  ) : (
                    <p className="uppercase">
                      Could not export a backup, so nothing was deleted
                      {state.message ? ` — ${state.message}` : ""}.
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
