import { Upload } from "lucide-react";
import type { AppTab } from "../types";

interface TopBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onTriggerUpload: () => void;
  activeJobsCount: number;
  totalJobsCount: number;
  isUploading: boolean;
}

export function TopBar({
  activeTab,
  onSelectTab,
  onTriggerUpload,
  activeJobsCount,
  totalJobsCount,
  isUploading,
}: TopBarProps) {
  const navItems: Array<{ id: AppTab; label: string }> = [
    { id: "studio", label: "Студия" },
    {
      id: "queue",
      label:
        activeJobsCount > 0
          ? `Очередь экспорта (${activeJobsCount})`
          : totalJobsCount > 0
          ? `Очередь экспорта (${totalJobsCount})`
          : "Очередь экспорта",
    },
    { id: "presets", label: "Пресеты" },
    { id: "shortcuts", label: "Клавиши" },
  ];

  return (
    <header className="h-14 shrink-0 border-b border-white/[0.08] bg-[#111318] px-6 flex items-center justify-between gap-8">
      <button
        type="button"
        onClick={() => onSelectTab("studio")}
        className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] rounded"
        style={{ fontFamily: "var(--font-display)" }}
      >
        КадрCut
      </button>

      <nav className="flex items-center gap-7" aria-label="Основная навигация">
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative py-4 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] ${
                isActive
                  ? "text-white"
                  : "text-zinc-400 hover:text-zinc-100"
              }`}
            >
              {item.label}
              {isActive && (
                <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#F97316]" />
              )}
            </button>
          );
        })}
      </nav>

      <div className="shrink-0">
        <button
          type="button"
          onClick={onTriggerUpload}
          disabled={isUploading}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] focus-visible:ring-offset-2 focus-visible:ring-offset-[#111318]"
        >
          <Upload className="w-3.5 h-3.5" />
          {isUploading ? "Загрузка..." : "Загрузить видео"}
        </button>
      </div>
    </header>
  );
}
