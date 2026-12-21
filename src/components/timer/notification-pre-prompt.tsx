import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ModalOverlay } from "@/components/ui/modal-overlay";
import { useNotificationStore } from "@/features/notifications/use-notification-store";
import { useTimerStore } from "@/features/timer/use-timer-store";
import { getPlatformCapabilities } from "@/lib/platform";

/**
 * The Android 13+ notification pre-prompt. Shown on the first timer start
 * before any system permission dialog: the user gets the why (one deadline
 * alert, even with the screen off) and an explicit Allow / Not now choice.
 * Only Allow reaches the system request; Not now dismisses without asking,
 * and the timer works either way. Settings → Notifications is the recovery
 * path after either choice.
 */
export function NotificationPrePrompt() {
  const status = useTimerStore((s) => s.status);
  const permission = useNotificationStore((s) => s.status);
  const promptChoice = useNotificationStore((s) => s.promptChoice);
  const recordPromptChoice = useNotificationStore((s) => s.recordPromptChoice);
  const requestPermission = useNotificationStore((s) => s.requestPermission);
  const requesting = useNotificationStore((s) => s.checking);

  const open =
    getPlatformCapabilities().usesDeadlineTimer &&
    status === "running" &&
    permission !== "granted" &&
    promptChoice === null;

  const handleAllow = async () => {
    await recordPromptChoice("allowed");
    await requestPermission();
    // The initial schedule attempt ran before permission existed and skipped.
    // Arm the still-running phase's deadline now that Allow may have granted.
    useTimerStore.getState().armCurrentDeadline();
  };

  const handleNotNow = () => {
    void recordPromptChoice("not_now");
  };

  return (
    <ModalOverlay
      open={open}
      // The pre-prompt is a choice, not a dismissible dialog: only the two
      // actions close it, so a stray tap outside can't skip the decision.
      onClose={() => {}}
      maxWidth="max-w-md"
      backdropClassName="bg-sahara-text/30"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Notification permission"
        className="flex flex-col items-center gap-4 px-6 py-7 md:px-10 md:py-9 text-center"
      >
        <div className="size-14 rounded-full bg-sahara-primary/10 flex items-center justify-center">
          <Bell className="size-6 text-sahara-primary" />
        </div>
        <h3 className="font-serif text-xl md:text-2xl text-sahara-text">
          Stay on schedule
        </h3>
        <p className="text-sm text-sahara-text-secondary leading-relaxed max-w-xs">
          Kairos sends one notification when a session or break ends — even if
          your screen is off or you&apos;re using another app. Your timer works
          either way.
        </p>
        <div className="flex items-center gap-3 mt-1">
          <Button
            variant="solid"
            intent="sahara"
            size="md"
            shape="rounded-full"
            disabled={requesting}
            onClick={() => void handleAllow()}
            className="px-6"
          >
            {requesting ? "Asking…" : "Allow"}
          </Button>
          <Button
            variant="ghost"
            intent="default"
            size="md"
            shape="rounded-full"
            disabled={requesting}
            onClick={handleNotNow}
            className="px-6"
          >
            Not now
          </Button>
        </div>
        <p className="text-[10px] md:text-[11px] text-sahara-text-muted mt-1">
          You can change this later in Settings → Notifications.
        </p>
      </div>
    </ModalOverlay>
  );
}
