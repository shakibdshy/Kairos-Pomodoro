import { AlertTriangle, X } from "lucide-react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";

interface ToastProps {
  title: string;
  message: string;
  onClose: () => void;
  className?: string;
}

export function Toast({ title, message, onClose, className }: ToastProps) {
  return createPortal(
    <div
      className={cn(
        "fixed kairos-toast z-[300] flex items-start gap-3 rounded-2xl border border-sahara-danger/30 bg-sahara-surface/95 p-4 shadow-2xl shadow-sahara-text/30 backdrop-blur-xl animate-in slide-in-from-top-2 fade-in duration-200",
        className,
      )}
      role="alert"
      aria-live="assertive"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-sahara-danger/15 text-sahara-danger">
        <AlertTriangle className="size-4" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1 pt-1">
        <p className="text-sm font-semibold text-sahara-text">{title}</p>
        <p className="mt-1 text-sm leading-relaxed text-sahara-text-muted">
          {message}
        </p>
      </div>
      <button
        type="button"
        onClick={onClose}
        className="-mr-1 -mt-1 rounded-lg p-2 text-sahara-text-muted transition-colors hover:bg-sahara-card hover:text-sahara-text"
        aria-label="Dismiss notification"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>,
    document.body,
  );
}
