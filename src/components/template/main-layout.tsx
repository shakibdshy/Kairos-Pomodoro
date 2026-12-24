import { AnimatePresence, m } from "framer-motion";
import { Minimize2 } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { SkipToMainLink } from "@/components/ui/skip-link";
import { useTimerStore } from "@/features/timer/use-timer-store";
import { useUIStore } from "@/features/ui/use-ui-store";
import { cn } from "@/lib/cn";
import { MobileNav } from "./mobile-nav";
import { Sidebar } from "./sidebar";

interface MainLayoutProps {
  children: ReactNode;
}

export function MainLayout({ children }: MainLayoutProps) {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const isFullscreenFocus = useUIStore((s) => s.isFullscreenFocus);
  const status = useTimerStore((s) => s.status);
  const location = useLocation();
  const hasMiniPlayer =
    !isFullscreenFocus &&
    status !== "idle" &&
    location.pathname !== "/" &&
    location.pathname !== "/timer";

  // Focus Mode is app-level only (as in v1.7.0): it hides the in-app chrome
  // and centres the countdown inside the existing window. It must never call
  // the Tauri window API — taking the OS window fullscreen is not this mode.

  return (
    // pt safe-area: Android's edge-to-edge status bar overlays the top of the
    // window, so the whole column starts below it (zero on desktop, where the
    // env() inset does not resolve).
    <div className="flex h-screen bg-sahara-bg text-sahara-text font-sans overflow-hidden pt-[var(--kairos-safe-area-top)] pl-[var(--kairos-safe-area-left)] pr-[var(--kairos-safe-area-right)]">
      <SkipToMainLink />
      <Sidebar
        isCollapsed={isCollapsed}
        isFullscreenFocus={isFullscreenFocus}
        onToggleCollapse={() => setIsCollapsed(!isCollapsed)}
      />

      <m.div className="flex-1 flex flex-col relative overflow-hidden min-w-0">
        <div
          className="hidden md:flex h-8 items-center justify-between pl-4 md:pl-8 pr-4 shrink-0"
          data-tauri-drag-region
        />

        <main
          id="main-content"
          tabIndex={-1}
          className={cn(
            "flex-1 scroll-smooth kairos-scroll-bottom outline-none",
            hasMiniPlayer && "kairos-scroll-with-mini-player",
            isFullscreenFocus ? "overflow-hidden" : "overflow-y-auto",
          )}
        >
          {children}
        </main>

        <AnimatePresence>
          {isFullscreenFocus && (
            <m.div
              initial={{ opacity: 0, scale: 0.8, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.8, y: 20 }}
              className="absolute kairos-focus-exit right-4 sm:right-8 z-50"
            >
              <Button
                variant="outline"
                size="icon-lg"
                intent="default"
                shape="rounded-full"
                onClick={() => useUIStore.getState().setFullscreenFocus(false)}
                className="bg-sahara-surface/80 shadow-xl border-sahara-border/40 hover:text-sahara-primary hover:border-sahara-primary/40 group max-sm:h-11 max-sm:w-11"
                title="Exit Focus Mode"
              >
                <Minimize2 className="size-5 transition-transform group-hover:scale-110" />
              </Button>
            </m.div>
          )}
        </AnimatePresence>

        <AnimatePresence initial={false}>
          {/* Opacity-only: a y/scale transform here would establish a
              containing block and break MobileNav's `position: fixed`. */}
          {!isFullscreenFocus && (
            <m.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22, ease: "easeOut" }}
            >
              <MobileNav />
            </m.div>
          )}
        </AnimatePresence>
      </m.div>
    </div>
  );
}
