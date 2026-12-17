import { AlertTriangle, CheckCircle2, Download, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { exportBackup, importBackup } from "@/lib/backup";
import { getSetting, setSetting } from "@/lib/db";
import { isTauri } from "@/lib/tauri";

const LAST_BACKUP_KEY = "last_backup_at";

type Status =
  | { kind: "idle" }
  | { kind: "working"; label: string }
  | { kind: "success"; label: string }
  | { kind: "error"; label: string };

export function SettingsBackupSection() {
  const [exportStatus, setExportStatus] = useState<Status>({ kind: "idle" });
  const [restoreStatus, setRestoreStatus] = useState<Status>({ kind: "idle" });
  const [lastBackup, setLastBackup] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);

  // Load last backup timestamp lazily on first interaction. Listening
  // imperatively keeps the handlers off the <section>, which is a static
  // element (`noStaticElementInteractions`).
  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    const refreshLastBackup = async () => {
      try {
        setLastBackup(await getSetting(LAST_BACKUP_KEY));
      } catch {
        // ignore
      }
    };
    const handler = () => {
      void refreshLastBackup();
    };
    el.addEventListener("mouseenter", handler);
    el.addEventListener("focusin", handler);
    return () => {
      el.removeEventListener("mouseenter", handler);
      el.removeEventListener("focusin", handler);
    };
  }, []);

  const handleExport = async () => {
    if (!isTauri()) return;
    setExportStatus({ kind: "working", label: "Preparing backup…" });
    const res = await exportBackup();
    if (res.ok) {
      const now = new Date().toISOString();
      try {
        await setSetting(LAST_BACKUP_KEY, now);
        setLastBackup(now);
      } catch {
        // ignore
      }
      setExportStatus({
        kind: "success",
        label: res.path ? `Saved to ${res.path}` : "Backup saved.",
      });
    } else if (res.error === "Cancelled") {
      setExportStatus({ kind: "idle" });
    } else {
      setExportStatus({ kind: "error", label: res.error ?? "Backup failed." });
    }
  };

  // Default action in the restore confirmation: put a fresh backup on disk
  // before anything is replaced. A cancelled export stays on the panel so the
  // user can choose again.
  const handleExportThenRestore = async () => {
    const res = await exportBackup();
    if (res.error === "Cancelled") return;
    if (!res.ok) {
      setRestoreStatus({ kind: "error", label: res.error ?? "Backup failed." });
      return;
    }
    await handleRestoreConfirmed();
  };

  const handleRestoreConfirmed = async () => {
    setConfirming(false);
    if (!isTauri()) return;
    setRestoreStatus({ kind: "working", label: "Restoring…" });
    const res = await importBackup();
    if (res.ok) {
      const total = res.counts
        ? Object.values(res.counts).reduce((a, b) => a + b, 0)
        : 0;
      // Build a brief per-table summary so the user can confirm what landed
      // (e.g. tasks: 12, sessions: 340). Only lists tables with > 0 rows.
      const detail = res.counts
        ? Object.entries(res.counts)
            .filter(([, n]) => n > 0)
            .map(([t, n]) => `${t}: ${n}`)
            .join(" · ")
        : "";
      setRestoreStatus({
        kind: "success",
        label: `Restored ${total} records${detail ? ` (${detail})` : ""}.${
          res.snapshotPath
            ? ` Your previous data was saved to ${res.snapshotPath}.`
            : ""
        } Restart the app to see all changes.`,
      });
    } else if (res.error === "Cancelled") {
      setRestoreStatus({ kind: "idle" });
    } else {
      setRestoreStatus({
        kind: "error",
        label: res.error ?? "Restore failed.",
      });
    }
  };

  return (
    <section ref={sectionRef}>
      <h3 className="font-serif text-xl md:text-2xl text-sahara-text mb-6 md:mb-8">
        Backup & Restore
      </h3>

      <div className="bg-sahara-bg/50 border border-sahara-border/15 rounded-xl md:rounded-2xl p-4 md:p-6 space-y-5">
        <p className="text-sm text-sahara-text-secondary leading-relaxed">
          Export all your data (sessions, tasks, categories, presets, settings,
          journal, and time blocks) to a single JSON file. Restore later or move
          your data to another device.
        </p>

        {/* Export */}
        <div className="pt-4 border-t border-sahara-border/20 space-y-3">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <p className="text-sm font-semibold text-sahara-text">
                Export backup
              </p>
              <p className="text-xs text-sahara-text-muted mt-0.5">
                {lastBackup
                  ? `Last backup: ${new Date(lastBackup).toLocaleString()}`
                  : "No backup created yet."}
              </p>
            </div>
            <Button
              variant="outline"
              intent="sahara"
              size="sm"
              shape="rounded-xl"
              disabled={exportStatus.kind === "working"}
              onClick={handleExport}
              className="gap-2 text-[11px]"
            >
              <Download className="size-3.5" />
              {exportStatus.kind === "working"
                ? exportStatus.label
                : "Export Backup"}
            </Button>
          </div>
          <StatusLine status={exportStatus} />
        </div>

        {/* Restore */}
        <div className="pt-4 border-t border-sahara-border/20 space-y-3">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <p className="text-sm font-semibold text-sahara-text">
                Restore from file
              </p>
              <p className="text-xs text-sahara-text-muted mt-0.5">
                Replaces all current data. Export a backup first.
              </p>
            </div>
            <Button
              variant="outline"
              intent="sahara"
              size="sm"
              shape="rounded-xl"
              disabled={restoreStatus.kind === "working" || confirming}
              onClick={() => setConfirming(true)}
              className="gap-2 text-[11px]"
            >
              <Upload className="size-3.5" />
              Restore Backup
            </Button>
          </div>

          {confirming && (
            <div className="flex items-start gap-3 bg-amber-500/10 border border-amber-500/30 rounded-lg p-3">
              <AlertTriangle className="size-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="flex-1 space-y-2">
                <p className="text-xs text-sahara-text-secondary leading-relaxed">
                  Restoring <strong>replaces all current data</strong> — tasks,
                  sessions, categories, presets, settings, time blocks, journal
                  entries, and badges. A snapshot of what you have now is saved
                  first as a kairos-pre-restore-*.json file in the app data
                  folder, and its location is shown when the restore finishes.
                </p>
                <div className="flex gap-2 flex-wrap">
                  <Button
                    variant="ghost"
                    intent="default"
                    size="xs"
                    onClick={() => setConfirming(false)}
                    className="text-[10px]"
                  >
                    Cancel
                  </Button>
                  <Button
                    variant="outline"
                    intent="sahara"
                    size="xs"
                    autoFocus
                    onClick={handleExportThenRestore}
                    className="text-[10px]"
                  >
                    Export first, then restore
                  </Button>
                  <Button
                    variant="solid"
                    intent="red"
                    size="xs"
                    onClick={handleRestoreConfirmed}
                    className="text-[10px]"
                  >
                    Restore without export
                  </Button>
                </div>
              </div>
            </div>
          )}

          <StatusLine status={restoreStatus} />
        </div>
      </div>
    </section>
  );
}

function StatusLine({ status }: { status: Status }) {
  if (status.kind === "idle" || status.kind === "working") {
    return status.kind === "working" ? (
      <p className="text-xs text-sahara-text-muted uppercase tracking-wider">
        {status.label}
      </p>
    ) : null;
  }
  if (status.kind === "success") {
    return (
      <p className="flex items-start gap-2 text-xs text-green-600 uppercase tracking-wider">
        <CheckCircle2 className="size-3.5 mt-0.5 shrink-0" />
        <span className="normal-case tracking-normal">{status.label}</span>
      </p>
    );
  }
  return (
    <p className="flex items-start gap-2 text-xs text-red-600 uppercase tracking-wider">
      <AlertTriangle className="size-3.5 mt-0.5 shrink-0" />
      <span className="normal-case tracking-normal">{status.label}</span>
    </p>
  );
}
