import { getCurrentWindow } from "@tauri-apps/api/window";
import { AnimatePresence, m } from "framer-motion";
import { Minimize2 } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useUIStore } from "@/features/ui/use-ui-store";
import { cn } from "@/lib/cn";
import { isTauri } from "@/lib/tauri";
import { MobileNav } from "./mobile-nav";
import { Sidebar } from "./sidebar";

interface MainLayoutProps {
  children: ReactNode;
}

export function MainLayout({ children }: MainLayoutProps) {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const isFullscreenFocus = useUIStore((s) => s.isFullscreenFocus);

  // Focus Mode takes the window fullscreen as well as hiding the in-app chrome.
  // Hiding chrome alone is not what the expand control promises — the window
  // stayed windowed, which is why the mode looked like it did nothing.
  //
  // Every entry and exit path goes through the store, so mirroring the state
  // here covers all of them (idle control, running control, floating exit,
  // sidebar, and the focus-complete actions). The capability
  // `core:window:allow-set-fullscreen` is what makes this call permitted; if it
  // is missing the call rejects, we log, and the in-app layout still works.
  useEffect(() => {
    if (!isTauri()) return;

    // Two error paths on purpose: getCurrentWindow() can throw synchronously in
    // a webview stub that has no window metadata, while setFullscreen rejects
    // asynchronously when the capability is not granted.
    try {
      void getCurrentWindow()
        .setFullscreen(isFullscreenFocus)
        .catch((error) => {
          console.warn("[FocusMode] Could not set window fullscreen:", error);
        });
    } catch (error) {
      console.warn("[FocusMode] Window API unavailable:", error);
    }
  }, [isFullscreenFocus]);

  // And mirror the window back in. Native fullscreen — green button, dragging
  // the window to the top, F11 — never passes through this component, so
  // without this the sidebar stayed open and the timer sat off-centre inside a
  // fullscreen window. Listening on resize also closes the reverse gap: Esc out
  // of native fullscreen now leaves Focus Mode instead of leaving the layout
  // stuck. Syncing through the store means every consumer follows.
  useEffect(() => {
    if (!isTauri()) return;

    let unlisten: (() => void) | undefined;
    let cancelled = false;

    void (async () => {
      try {
        const win = getCurrentWindow();
        unlisten = await win.onResized(async () => {
          try {
            const native = await win.isFullscreen();
            if (
              !cancelled &&
              native !== useUIStore.getState().isFullscreenFocus
            ) {
              useUIStore.getState().setFullscreenFocus(native);
            }
          } catch {
            // Mid-animation the value can be transient; the next resize settles it.
          }
        });
      } catch (error) {
        console.warn("[FocusMode] Window events unavailable:", error);
      }
    })();

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  return (
    <div className="flex h-screen bg-sahara-bg text-sahara-text font-sans overflow-hidden">
      <Sidebar
        isCollapsed={isCollapsed}
        isFullscreenFocus={isFullscreenFocus}
        onToggleCollapse={() => setIsCollapsed(!isCollapsed)}
      />

      <m.div className="flex-1 flex flex-col relative overflow-hidden min-w-0">
        <div
          className="h-8 flex items-center justify-between pl-4 md:pl-8 pr-4 shrink-0"
          data-tauri-drag-region
        />

        <div
          className={cn(
            "flex-1 scroll-smooth pb-20 md:pb-0",
            isFullscreenFocus ? "overflow-hidden" : "overflow-y-auto",
          )}
        >
          {children}
        </div>

        <AnimatePresence>
          {isFullscreenFocus && (
            <m.div
              initial={{ opacity: 0, scale: 0.8, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.8, y: 20 }}
              className="absolute bottom-8 right-8 z-50"
            >
              <Button
                variant="outline"
                size="icon-lg"
                intent="default"
                shape="rounded-full"
                onClick={() => useUIStore.getState().setFullscreenFocus(false)}
                className="bg-sahara-surface/80 backdrop-blur-md shadow-xl border-sahara-border/40 hover:text-sahara-primary hover:border-sahara-primary/40 group"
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
