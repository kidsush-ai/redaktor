import { Plus, Scissors, Sparkles, Trash2, Waves } from "lucide-react";
import type {
  AnalyzeMode,
  AutoCutConfig,
  ClipSegment,
  PlatformFocus,
  TargetLength,
  VideoAsset,
} from "../types";
import {
  CLIP_TRACK_COLORS,
  formatBytes,
  formatDurationShort,
  formatTimecode,
} from "../utils/time";

interface ClipsSidebarProps {
  video: VideoAsset;
  clips: ClipSegment[];
  activeClipId: string | null;
  autoConfig: AutoCutConfig;
  isAnalyzing: boolean;
  analyzeError: string | null;
  analyzeNotice: string | null;
  onChangeAutoConfig: (next: AutoCutConfig) => void;
  onRunAutoCut: (overrideMode?: AnalyzeMode) => void;
  onDeleteSourceVideo: () => void;
  onSelectClip: (clipId: string) => void;
  onToggleClipCheck: (clipId: string) => void;
  onDeleteClip: (clipId: string) => void;
  onAddManualClip: () => void;
  onToggleAllChecks: (checked: boolean) => void;
}

export function ClipsSidebar({
  video,
  clips,
  activeClipId,
  autoConfig,
  isAnalyzing,
  analyzeError,
  analyzeNotice,
  onChangeAutoConfig,
  onRunAutoCut,
  onDeleteSourceVideo,
  onSelectClip,
  onToggleClipCheck,
  onDeleteClip,
  onAddManualClip,
  onToggleAllChecks,
}: ClipsSidebarProps) {
  const checkedCount = clips.filter((c) => c.selected).length;

  return (
    <aside className="w-[310px] shrink-0 border-r border-white/[0.08] bg-[#13161B] flex flex-col min-h-0">
      {/* Source video info */}
      <div className="p-4 border-b border-white/[0.08]">
        <div className="flex items-center justify-between gap-2 mb-1">
          <div className="text-xs font-medium text-zinc-400">Исходное видео</div>
          <button
            type="button"
            onClick={onDeleteSourceVideo}
            title="Удалить исходное видео"
            className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-red-400 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
            Удалить
          </button>
        </div>
        <div className="text-sm font-semibold text-white truncate" title={video.name}>
          {video.name}
        </div>
        <div className="mt-1.5 flex items-center gap-1.5 text-xs text-zinc-400 tabular-nums font-mono">
          <span>{video.width}×{video.height}</span>
          <span aria-hidden="true">·</span>
          <span>{Math.round(video.fps)} fps</span>
          <span aria-hidden="true">·</span>
          <span>{formatTimecode(video.duration)}</span>
          <span aria-hidden="true">·</span>
          <span>{formatBytes(video.sizeBytes)}</span>
        </div>
      </div>

      {/* Auto-Cut Controls */}
      <div className="p-4 border-b border-white/[0.08] space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold text-zinc-200 tracking-wide">
            Автоматическая нарезка
          </h2>
        </div>

        {/* Method segmented control */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-md bg-[#0D0F12] border border-white/[0.06]">
          <button
            type="button"
            onClick={() => onChangeAutoConfig({ ...autoConfig, mode: "ai" as AnalyzeMode })}
            className={`flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
              autoConfig.mode === "ai"
                ? "bg-[#1E232D] text-white"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-[#F97316]" />
            ИИ-анализ
          </button>
          <button
            type="button"
            onClick={() =>
              onChangeAutoConfig({ ...autoConfig, mode: "acoustic" as AnalyzeMode })
            }
            className={`flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
              autoConfig.mode === "acoustic"
                ? "bg-[#1E232D] text-white"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Waves className="w-3.5 h-3.5 text-[#F97316]" />
            Сцены и звук
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <label className="block">
            <span className="block text-[11px] text-zinc-400 mb-1">Длина клипа</span>
            <select
              value={autoConfig.targetLength}
              onChange={(e) =>
                onChangeAutoConfig({
                  ...autoConfig,
                  targetLength: e.target.value as TargetLength,
                })
              }
              className="w-full h-8 px-2 text-xs bg-[#0D0F12] text-zinc-100 border border-white/[0.1] rounded focus:outline-none focus:border-[#F97316]"
            >
              <option value="short">15–28 сек</option>
              <option value="medium">25–50 сек</option>
              <option value="long">45–75 сек</option>
            </select>
          </label>

          <label className="block">
            <span className="block text-[11px] text-zinc-400 mb-1">Фрагментов</span>
            <select
              value={autoConfig.clipCount}
              onChange={(e) =>
                onChangeAutoConfig({
                  ...autoConfig,
                  clipCount: Number(e.target.value),
                })
              }
              className="w-full h-8 px-2 text-xs bg-[#0D0F12] text-zinc-100 border border-white/[0.1] rounded focus:outline-none focus:border-[#F97316]"
            >
              <option value={3}>до 3 клипов</option>
              <option value={5}>до 5 клипов</option>
              <option value={8}>до 8 клипов</option>
            </select>
          </label>
        </div>

        <label className="block">
          <span className="block text-[11px] text-zinc-400 mb-1">Формат площадки</span>
          <select
            value={autoConfig.platform}
            onChange={(e) =>
              onChangeAutoConfig({
                ...autoConfig,
                platform: e.target.value as PlatformFocus,
              })
            }
            className="w-full h-8 px-2 text-xs bg-[#0D0F12] text-zinc-100 border border-white/[0.1] rounded focus:outline-none focus:border-[#F97316]"
          >
            <option value="all">YouTube Shorts и TikTok</option>
            <option value="tiktok">TikTok (быстрые хуки)</option>
            <option value="shorts">YouTube Shorts (сюжетные)</option>
          </select>
        </label>

        <button
          type="button"
          onClick={() => onRunAutoCut()}
          disabled={isAnalyzing}
          className="w-full h-9 flex items-center justify-center gap-2 text-xs font-semibold text-white bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-60 rounded-md transition-colors cursor-pointer"
        >
          <Scissors className="w-3.5 h-3.5" />
          {isAnalyzing
            ? autoConfig.mode === "ai"
              ? "ИИ анализирует видео..."
              : "Поиск сцен и пиков..."
            : clips.length > 0
            ? "Нарезать заново"
            : "Нарезать автоматически"}
        </button>

        {analyzeNotice && !analyzeError && (
          <div className="p-2.5 rounded bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-200 leading-relaxed">
            {analyzeNotice}
          </div>
        )}

        {analyzeError && (
          <div className="p-2.5 rounded bg-red-500/10 border border-red-500/25 text-[11px] text-red-300 leading-relaxed space-y-2">
            <div>{analyzeError}</div>
            {autoConfig.mode === "ai" && (
              <button
                type="button"
                onClick={() => {
                  onChangeAutoConfig({ ...autoConfig, mode: "acoustic" });
                  onRunAutoCut("acoustic");
                }}
                className="w-full py-1.5 px-2 text-[11px] font-semibold text-white bg-[#1E232D] hover:bg-[#28303E] border border-white/[0.12] rounded transition-colors cursor-pointer"
              >
                Нарезать по сценам и звуку сейчас
              </button>
            )}
          </div>
        )}
      </div>

      {/* Clips list header */}
      <div className="px-4 py-2.5 border-b border-white/[0.06] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={clips.length > 0 && checkedCount === clips.length}
            onChange={(e) => onToggleAllChecks(e.target.checked)}
            disabled={clips.length === 0}
            aria-label="Выбрать все фрагменты"
            className="w-3.5 h-3.5 accent-[#F97316] rounded cursor-pointer"
          />
          <span className="text-xs font-medium text-zinc-300 tabular-nums">
            Фрагменты ({clips.length})
          </span>
        </div>

        <button
          type="button"
          onClick={onAddManualClip}
          className="inline-flex items-center gap-1 text-xs text-zinc-300 hover:text-white transition-colors cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Добавить
        </button>
      </div>

      {/* Clips list */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {clips.length === 0 ? (
          <div className="py-10 px-4 text-center text-xs text-zinc-500 leading-relaxed">
            Нажмите «Нарезать автоматически», чтобы студия сама нашла фрагменты, или создайте отрезок вручную.
          </div>
        ) : (
          clips.map((clip, index) => {
            const isActive = clip.id === activeClipId;
            const dur = Math.max(0, clip.endTime - clip.startTime);
            const trackColor = CLIP_TRACK_COLORS[clip.colorIndex % CLIP_TRACK_COLORS.length];

            return (
              <div
                key={clip.id}
                onClick={() => onSelectClip(clip.id)}
                className={`group rounded-md border p-3 transition-colors cursor-pointer ${
                  isActive
                    ? "bg-[#1C212B] border-[#F97316]/60"
                    : "bg-[#171A21] border-white/[0.06] hover:border-white/[0.15]"
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={clip.selected}
                    onClick={(e) => e.stopPropagation()}
                    onChange={() => onToggleClipCheck(clip.id)}
                    aria-label={`Выбрать ${clip.title}`}
                    className="mt-0.5 w-3.5 h-3.5 accent-[#F97316] shrink-0 cursor-pointer"
                  />

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 mb-1">
                      <span
                        className="w-2 h-2 rounded-xs shrink-0"
                        style={{ backgroundColor: trackColor }}
                      />
                      <span className="text-xs font-semibold text-white truncate">
                        {index + 1}. {clip.title}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 text-[11px] font-mono text-zinc-400 tabular-nums">
                      <span>{formatTimecode(clip.startTime, true)}</span>
                      <span aria-hidden="true">–</span>
                      <span>{formatTimecode(clip.endTime, true)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-zinc-300">{formatDurationShort(dur)}</span>
                    </div>

                    {clip.hook && (
                      <p className="mt-1.5 text-[11px] text-zinc-400 line-clamp-2 leading-snug">
                        {clip.hook}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteClip(clip.id);
                    }}
                    aria-label={`Удалить ${clip.title}`}
                    className="opacity-0 group-hover:opacity-100 p-1 text-zinc-500 hover:text-red-400 transition-opacity cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
