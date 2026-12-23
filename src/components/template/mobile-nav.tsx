import {
  BarChart2,
  BookOpen,
  Calendar,
  CheckSquare,
  Settings,
  Timer,
} from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { cn } from "@/lib/cn";

const NAV_ITEMS = [
  { path: "/", label: "Timer", icon: Timer },
  { path: "/tasks", label: "Tasks", icon: CheckSquare },
  { path: "/calendar", label: "Calendar", icon: Calendar },
  { path: "/analytics", label: "Analytics", icon: BarChart2 },
  { path: "/journal", label: "Journal", icon: BookOpen },
  { path: "/settings", label: "Settings", icon: Settings },
] as const;

export function MobileNav() {
  const location = useLocation();
  const navigate = useNavigate();

  return (
    <nav className="md:hidden fixed bottom-0 left-[var(--kairos-safe-area-left)] right-[var(--kairos-safe-area-right)] z-50 bg-sahara-surface/95 backdrop-blur-lg border-t border-sahara-border/30 pb-[var(--kairos-safe-area-bottom)]">
      {/* Six equal columns so every tab stays on-screen at 320px without the
          labels colliding or Help/Settings overflowing off the right edge. */}
      <div className="grid grid-cols-6">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = location.pathname === item.path;
          return (
            <button
              type="button"
              key={item.path}
              onClick={() => navigate(item.path)}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "relative flex min-h-[52px] min-w-0 flex-col items-center justify-center gap-1 px-0.5 py-2 transition-colors duration-200 cursor-pointer",
                isActive
                  ? "text-sahara-primary"
                  : "text-sahara-text-muted hover:text-sahara-text-secondary",
              )}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-1/2 -translate-x-1/2 h-0.5 w-5 rounded-full bg-sahara-primary"
                />
              )}
              <Icon
                className={cn(
                  "size-[18px] shrink-0 transition-colors",
                  isActive && "stroke-[2.5px]",
                )}
              />
              <span
                className={cn(
                  "w-full truncate text-center text-[9px] leading-none font-bold tracking-tight uppercase",
                  isActive && "font-extrabold",
                )}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
