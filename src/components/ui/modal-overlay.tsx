import { X } from "lucide-react";
import { type ReactNode, useEffect, useEffectEvent } from "react";
import { createPortal } from "react-dom";
import { useEscapeClose } from "@/hooks/use-escape-close";
import { cn } from "@/lib/cn";

interface ModalOverlayProps {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  maxWidth?: string;
  backdropClassName?: string;
  showCloseButton?: boolean;
}

export function ModalOverlay({
  open,
  onClose,
  children,
  maxWidth = "max-w-lg",
  backdropClassName = "bg-sahara-text/20",
  showCloseButton = false,
}: ModalOverlayProps) {
  useEscapeClose(open, onClose);

  const onCloseEvent = useEffectEvent(() => {
    onClose();
  });

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseEvent();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-100 flex items-center justify-center kairos-safe-frame">
      {/* Click-to-dismiss backdrop. A real (unfocusable) button so the click
          target has button semantics without adding a tab stop. */}
      <button
        type="button"
        aria-label="Close"
        className={cn(
          "absolute inset-0 backdrop-blur-sm kairos-modal-backdrop-in",
          backdropClassName,
        )}
        tabIndex={-1}
        onClick={onClose}
      />
      <div
        className={cn(
          "relative w-full bg-sahara-surface rounded-3xl shadow-2xl overflow-y-auto kairos-modal-panel kairos-modal-panel-in",
          maxWidth,
        )}
      >
        {showCloseButton && (
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 z-10 p-2 text-sahara-text-muted hover:text-sahara-text hover:bg-sahara-card rounded-full transition-colors"
          >
            <X className="size-5" />
          </button>
        )}
        {children}
      </div>
    </div>,
    document.body,
  );
}
