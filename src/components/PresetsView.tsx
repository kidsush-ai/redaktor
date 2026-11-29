import { Check } from "lucide-react";
import type { StudioPreset } from "../types";

export const STUDIO_PRESETS: StudioPreset[] = [
  {
    id: "tiktok-dynamic",
    name: "TikTok · Динамичные хуки",
    description:
      "Короткие фрагменты 15–28 сек, плотный вертикальный кроп 9:16, субтитры «Караоке» по центру и сочный цвет.",
    aspectRatio: "9:16",
    framing: "crop",
    quality: "1080p60",
    compression: "high",
    format: "mp4",
    burnCaptions: true,
    captionPosition: "center",
    subtitleStyle: "karaoke",
    filterPreset: "vivid",
    normalizeAudio: true,
    targetLength: "short",
    platform: "tiktok",
  },
  {
    id: "shorts-story",
    name: "YouTube Shorts · Сюжет и диалоги",
    description:
      "Завершённые мысли 25–50 сек, 1080p60 MP4, жёлтые акцентные субтитры снизу и киноконтраст.",
    aspectRatio: "9:16",
    framing: "crop",
    quality: "1080p60",
    compression: "balanced",
    format: "mp4",
    burnCaptions: true,
    captionPosition: "bottom",
    subtitleStyle: "highlight",
    filterPreset: "cinematic",
    normalizeAudio: true,
    targetLength: "medium",
    platform: "shorts",
  },
  {
    id: "screencast-blur",
    name: "Обзоры экрана и игры (Размытый фон)",
    description:
      "Сохраняет весь широкий кадр 16:9 целиком на фоне мягкого размытия с HDR-чёткостью в 4K MOV для монтажа.",
    aspectRatio: "9:16",
    framing: "blur",
    quality: "2160p30",
    compression: "high",
    format: "mov",
    burnCaptions: false,
    captionPosition: "bottom",
    subtitleStyle: "boxed",
    filterPreset: "sharp",
    normalizeAudio: true,
    targetLength: "medium",
    platform: "all",
  },
  {
    id: "fast-draft",
    name: "Быстрый черновик (WebM / 720p)",
    description:
      "Лёгкий файл WebM в 720p с компактным сжатием — идеально для быстрой отправки в мессенджерах.",
    aspectRatio: "9:16",
    framing: "crop",
    quality: "720p30",
    compression: "compact",
    format: "webm",
    burnCaptions: true,
    captionPosition: "bottom",
    subtitleStyle: "boxed",
    filterPreset: "none",
    normalizeAudio: true,
    targetLength: "short",
    platform: "all",
  },
];

interface PresetsViewProps {
  activePresetId: string | null;
  onApplyPreset: (preset: StudioPreset) => void;
}

export function PresetsView({ activePresetId, onApplyPreset }: PresetsViewProps) {
  return (
    <div className="flex-1 overflow-y-auto bg-[#0D0F12] p-8">
      <div className="max-w-4xl mx-auto">
        <div className="mb-6">
          <h1 className="text-xl font-bold text-white tracking-tight">
            Пресеты нарезки и экспорта
          </h1>
          <p className="text-xs text-zinc-400 mt-1">
            Выберите готовый профиль под формат вашего контента — кадрирование, качество, формат файла, субтитры и цветофильтр применятся автоматически.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {STUDIO_PRESETS.map((preset) => {
            const isSelected = activePresetId === preset.id;
            return (
              <div
                key={preset.id}
                className={`rounded-lg border p-5 flex flex-col justify-between transition-colors bg-[#14171C] ${
                  isSelected ? "border-[#F97316]" : "border-white/[0.08]"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <h2 className="text-sm font-semibold text-white">
                      {preset.name}
                    </h2>
                    {isSelected && (
                      <span className="inline-flex items-center gap-1 text-xs text-[#F97316] font-medium">
                        <Check className="w-3.5 h-3.5" />
                        Активен
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-400 leading-relaxed mb-4">
                    {preset.description}
                  </p>
                  <div className="text-[11px] font-mono text-zinc-400 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span>{preset.aspectRatio}</span>
                    <span aria-hidden="true">·</span>
                    <span>{preset.quality}</span>
                    <span aria-hidden="true">·</span>
                    <span>{preset.format.toUpperCase()}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {preset.burnCaptions
                        ? `Субтитры: ${preset.subtitleStyle}`
                        : "Без субтитров"}
                    </span>
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => onApplyPreset(preset)}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#1E232D] hover:bg-[#F97316] border border-white/[0.08] hover:border-[#F97316] rounded transition-colors cursor-pointer"
                  >
                    Применить пресет
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
