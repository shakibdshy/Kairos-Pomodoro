import { cn } from "@/lib/cn";
import type { SidebarTab } from "./settings-sidebar";

interface SettingsMobileTabsProps {
  tabs: SidebarTab[];
  activeTab: string;
  onTabChange: (id: string) => void;
}

export function SettingsMobileTabs({
  tabs,
  activeTab,
  onTabChange,
}: SettingsMobileTabsProps) {
  return (
    <div className="md:hidden mb-6">
      <div className="grid grid-cols-2 gap-2 pb-1">
        {tabs.map((tab) => (
          <button
            type="button"
            key={tab.id}
            onClick={() => onTabChange(tab.id)}
            className={cn(
              "flex min-h-12 w-full items-center justify-center gap-1 px-2 py-2 rounded-xl text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap",
              activeTab === tab.id
                ? "bg-sahara-primary text-sahara-on-primary"
                : "bg-sahara-card text-sahara-text-muted hover:text-sahara-text-secondary border border-sahara-border/20",
            )}
          >
            <tab.icon className="size-4" />
            {tab.label}
          </button>
        ))}
      </div>
    </div>
  );
}
