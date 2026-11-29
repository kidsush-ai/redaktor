import { useEffect, useState } from "react";
import {
  Download,
  Plus,
  Trash2,
  Layers,
  Sparkles,
  FileUp,
  RotateCcw,
  Image as ImageIcon,
  RefreshCw,
  Eye,
  Check,
} from "lucide-react";
import type {
  CaptionPosition,
  ClipSegment,
  ClipTransitionType,
  ExportCompression,
  ExportFormat,
  FrameAspect,
  FramingMode,
  QualityPreset,
  SubtitleSize,
  SubtitleStyle,
} from "../types";
import {
  COMPRESSION_OPTIONS,
  estimateExportBytes,
  EXPORT_FORMAT_OPTIONS,
  FRAME_ASPECT_OPTIONS,
  QUALITY_PRESET_OPTIONS,
  resolveExportDimensions,
} from "../utils/exportConfig";
import {
  DEFAULT_FILTER_SETTINGS,
  parseSrtContent,
  SUBTITLE_SIZES,
  SUBTITLE_STYLES,
  VIDEO_FILTER_PRESETS,
} from "../utils/filters";
import {
  downloadThumbnailPng,
  type GeneratedThumbnail,
} from "../utils/thumbnailGenerator";
import {
  formatBytes,
  formatDurationShort,
  formatTimecode,
  parseTimeInput,
} from "../utils/time";

export type InspectorTab = "frame" | "subtitles" | "filters" | "thumbnails";

interface InspectorPanelProps {
  videoId: string;
  clip: ClipSegment | null;
  allClips: ClipSegment[];
  videoDuration: number;
  currentTime: number;
  quality: QualityPreset;
  compression: ExportCompression;
  exportFormat: ExportFormat;
  normalizeAudio: boolean;
  selectedClipsCount: number;
  activeTab: InspectorTab;
  thumbnailsByClip: Record<string, GeneratedThumbnail[]>;
  selectedThumbByClip: Record<string, string>;
  isGeneratingThumbs: boolean;
  thumbProgressText: string | null;
  thumbError: string | null;
  onChangeTab: (tab: InspectorTab) => void;
  onFocusCue: (cueId: string | null, seekTime?: number) => void;
  onSelectClip: (clipId: string) => void;
  onGenerateThumbnailsForClip: (clip: ClipSegment) => void;
  onGenerateThumbnailsForSelected: () => void;
  onSelectThumbnail: (clipId: string, thumbId: string) => void;
  onChangeQuality: (q: QualityPreset) => void;
  onChangeCompression: (c: ExportCompression) => void;
  onChangeExportFormat: (f: ExportFormat) => void;
  onChangeNormalizeAudio: (val: boolean) => void;
  onUpdateClip: (clipId: string, patch: Partial<ClipSegment>) => void;
  onExportClip: (clip: ClipSegment) => void;
  onExportSelected: () => void;
}

export function InspectorPanel({
  videoId,
  clip,
  allClips,
  videoDuration,
  currentTime,
  quality,
  compression,
  exportFormat,
  normalizeAudio,
  selectedClipsCount,
  activeTab: tab,
  thumbnailsByClip,
  selectedThumbByClip,
  isGeneratingThumbs,
  thumbProgressText,
  thumbError,
  onChangeTab: setTab,
  onFocusCue,
  onSelectClip,
  onGenerateThumbnailsForClip,
  onGenerateThumbnailsForSelected,
  onSelectThumbnail,
  onChangeQuality,
  onChangeCompression,
  onChangeExportFormat,
  onChangeNormalizeAudio,
  onUpdateClip,
  onExportClip,
  onExportSelected,
}: InspectorPanelProps) {
  const [startText, setStartText] = useState("");
  const [endText, setEndText] = useState("");
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [subError, setSubError] = useState<string | null>(null);

  useEffect(() => {
    if (!clip) return;
    setStartText(formatTimecode(clip.startTime, true));
    setEndText(formatTimecode(clip.endTime, true));
    setSubError(null);
  }, [clip?.id, clip?.startTime, clip?.endTime]);

  const renderTabBar = () => (
    <div className="p-3 border-b border-white/[0.08] bg-[#111318]">
      <div className="grid grid-cols-4 gap-1 p-1 rounded-md bg-[#0D0F12] border border-white/[0.06]">
        {(
          [
            ["frame", "Кадр"],
            ["subtitles", "Субтитры"],
            ["filters", "Фильтры"],
            ["thumbnails", "Обложки"],
          ] as Array<[InspectorTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`py-1.5 px-1 text-[11px] font-semibold rounded transition-colors cursor-pointer whitespace-nowrap truncate ${
              tab === id
                ? "bg-[#F97316] text-white"
                : "text-zinc-300 hover:text-white hover:bg-white/[0.04]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );

  if (!clip) {
    return (
      <aside className="w-[330px] shrink-0 border-l border-white/[0.08] bg-[#13161B] flex flex-col min-h-0">
        {renderTabBar()}
        <div className="flex-1 p-6 flex items-center justify-center text-center">
          <div className="text-xs text-zinc-400 leading-relaxed max-w-[230px]">
            Выберите или создайте фрагмент в списке слева, чтобы настроить кадрирование, субтитры, фильтры и обложки.
          </div>
        </div>
      </aside>
    );
  }

  const clipDuration = Math.max(0, clip.endTime - clip.startTime);

  const commitStart = () => {
    const parsed = parseTimeInput(startText);
    if (parsed !== null) {
      const clamped = Math.max(0, Math.min(clip.endTime - 1, parsed));
      onUpdateClip(clip.id, { startTime: Math.round(clamped * 10) / 10 });
    } else {
      setStartText(formatTimecode(clip.startTime, true));
    }
  };

  const commitEnd = () => {
    const parsed = parseTimeInput(endText);
    if (parsed !== null) {
      const clamped = Math.max(clip.startTime + 1, Math.min(videoDuration, parsed));
      onUpdateClip(clip.id, { endTime: Math.round(clamped * 10) / 10 });
    } else {
      setEndText(formatTimecode(clip.endTime, true));
    }
  };

  const addCaptionCue = () => {
    const lastEnd =
      clip.captions.length > 0
        ? clip.captions[clip.captions.length - 1].endOffset
        : 0;
    const s = Math.min(Math.max(0, lastEnd), Math.max(0, clipDuration - 1));
    const e = Math.min(clipDuration, s + 3);
    const newId = crypto.randomUUID();
    const roundedStart = Math.round(s * 10) / 10;
    onUpdateClip(clip.id, {
      burnCaptions: true,
      captions: [
        ...clip.captions,
        {
          id: newId,
          startOffset: roundedStart,
          endOffset: Math.round(e * 10) / 10,
          text: "Новая фраза",
        },
      ],
    });
    onFocusCue(newId, clip.startTime + roundedStart + 0.05);
  };

  const handleGenerateAiSubtitles = async () => {
    setIsTranscribing(true);
    setSubError(null);
    try {
      const res = await fetch(`/api/videos/${videoId}/transcribe-clip`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          startTime: clip.startTime,
          endTime: clip.endTime,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Ошибка генерации субтитров.");
      }
      if (Array.isArray(data.captions) && data.captions.length > 0) {
        onUpdateClip(clip.id, {
          burnCaptions: true,
          captions: data.captions,
        });
        const firstCue = data.captions[0];
        onFocusCue(firstCue.id, clip.startTime + (firstCue.startOffset || 0) + 0.05);
      } else {
        setSubError("Речь в этом фрагменте не распознана.");
      }
    } catch (err) {
      setSubError(
        err instanceof Error ? err.message : "Не удалось создать субтитры."
      );
    } finally {
      setIsTranscribing(false);
    }
  };

  const handleImportSrt = async (file: File) => {
    setSubError(null);
    const text = await file.text();
    const parsed = parseSrtContent(text, clip.startTime, clipDuration);
    if (parsed.length === 0) {
      setSubError("В файле .srt не найдено фраз для этого отрезка времени.");
      return;
    }
    onUpdateClip(clip.id, {
      burnCaptions: true,
      captions: parsed,
    });
    onFocusCue(parsed[0].id, clip.startTime + parsed[0].startOffset + 0.05);
  };

  return (
    <aside className="w-[330px] shrink-0 border-l border-white/[0.08] bg-[#13161B] flex flex-col min-h-0">
      {renderTabBar()}

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {tab === "frame" && (
          <>
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-zinc-200">
                  Параметры клипа
                </h2>
                <span className="text-xs font-mono text-zinc-400 tabular-nums">
                  {formatDurationShort(clipDuration)}
                </span>
              </div>

              <label className="block">
                <span className="block text-[11px] text-zinc-400 mb-1">
                  Название клипа
                </span>
                <input
                  type="text"
                  value={clip.title}
                  onChange={(e) => onUpdateClip(clip.id, { title: e.target.value })}
                  className="w-full h-8 px-2.5 text-xs bg-[#0D0F12] text-white border border-white/[0.1] rounded focus:outline-none focus:border-[#F97316]"
                />
              </label>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[11px] text-zinc-400">Начало</span>
                    <button
                      type="button"
                      onClick={() => {
                        const nextStart = Math.max(
                          0,
                          Math.min(
                            clip.endTime - 1,
                            Math.round(currentTime * 10) / 10
                          )
                        );
                        onUpdateClip(clip.id, { startTime: nextStart });
                      }}
                      title="Установить начало по текущему времени (I)"
                      className="text-[10px] font-mono text-[#F97316] hover:underline cursor-pointer"
                    >
                      [ От курсора
                    </button>
                  </div>
                  <input
                    type="text"
                    value={startText}
                    onChange={(e) => setStartText(e.target.value)}
                    onBlur={commitStart}
                    onKeyDown={(e) => e.key === "Enter" && commitStart()}
                    className="w-full h-8 px-2.5 text-xs font-mono tabular-nums bg-[#0D0F12] text-white border border-white/[0.1] rounded focus:outline-none focus:border-[#F97316]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[11px] text-zinc-400">Конец</span>
                    <button
                      type="button"
                      onClick={() => {
                        const nextEnd = Math.min(
                          videoDuration,
                          Math.max(
                            clip.startTime + 1,
                            Math.round(currentTime * 10) / 10
                          )
                        );
                        onUpdateClip(clip.id, { endTime: nextEnd });
                      }}
                      title="Установить конец по текущему времени (O)"
                      className="text-[10px] font-mono text-[#F97316] hover:underline cursor-pointer"
                    >
                      До курсора ]
                    </button>
                  </div>
                  <input
                    type="text"
                    value={endText}
                    onChange={(e) => setEndText(e.target.value)}
                    onBlur={commitEnd}
                    onKeyDown={(e) => e.key === "Enter" && commitEnd()}
                    className="w-full h-8 px-2.5 text-xs font-mono tabular-nums bg-[#0D0F12] text-white border border-white/[0.1] rounded focus:outline-none focus:border-[#F97316]"
                  />
                </div>
              </div>
            </div>

            <hr className="border-white/[0.06]" />

            <div className="space-y-3">
              <h3 className="text-xs font-semibold text-zinc-200">
                Формат кадра
              </h3>

              <div className="grid grid-cols-4 gap-1 p-1 rounded-md bg-[#0D0F12] border border-white/[0.06]">
                {FRAME_ASPECT_OPTIONS.map((opt) => {
                  const active = (clip.aspectRatio || "9:16") === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      title={opt.description}
                      onClick={() =>
                        onUpdateClip(clip.id, {
                          aspectRatio: opt.id as FrameAspect,
                        })
                      }
                      className={`py-1.5 text-xs font-mono font-medium rounded transition-colors cursor-pointer ${
                        active
                          ? "bg-[#F97316] text-white"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-1 p-1 rounded-md bg-[#0D0F12] border border-white/[0.06]">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateClip(clip.id, { framing: "crop" as FramingMode })
                  }
                  className={`py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                    clip.framing === "crop"
                      ? "bg-[#1E232D] text-white"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  Заполнение
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateClip(clip.id, { framing: "blur" as FramingMode })
                  }
                  className={`py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                    clip.framing === "blur"
                      ? "bg-[#1E232D] text-white"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  Размытый фон
                </button>
              </div>

              {clip.framing === "crop" && (
                <div className="space-y-3">
                  <div>
                    <div className="flex items-center justify-between text-[11px] mb-1">
                      <span className="text-zinc-400">Горизонтальное смещение</span>
                      <span className="font-mono text-zinc-300 tabular-nums">
                        {clip.focusX}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={clip.focusX}
                      onChange={(e) =>
                        onUpdateClip(clip.id, { focusX: Number(e.target.value) })
                      }
                      className="w-full cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[11px] mb-1">
                      <span className="text-zinc-400">Масштаб кадра</span>
                      <span className="font-mono text-zinc-300 tabular-nums">
                        {clip.zoom.toFixed(1)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={2.0}
                      step={0.1}
                      value={clip.zoom}
                      onChange={(e) =>
                        onUpdateClip(clip.id, { zoom: Number(e.target.value) })
                      }
                      className="w-full cursor-pointer"
                    />
                  </div>
                </div>
              )}
            </div>

            <hr className="border-white/[0.06]" />

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-zinc-200">
                  Переход (вход / выход)
                </h3>
                {(clip.transition || "cut") !== "cut" && (
                  <span className="text-[11px] font-mono text-zinc-400 tabular-nums">
                    {(clip.transitionDuration || 0.5).toFixed(1)} с
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-1 p-1 rounded-md bg-[#0D0F12] border border-white/[0.06]">
                {(
                  [
                    ["cut", "Резкая склейка"],
                    ["fade", "Затухание"],
                    ["wipe", "Вытеснение"],
                  ] as Array<[ClipTransitionType, string]>
                ).map(([id, label]) => {
                  const active = (clip.transition || "cut") === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onUpdateClip(clip.id, { transition: id })}
                      className={`py-1.5 px-1 text-[11px] font-medium rounded transition-colors cursor-pointer truncate ${
                        active
                          ? "bg-[#F97316] text-white"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                      title={label}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              {(clip.transition || "cut") !== "cut" && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-zinc-400">Длительность:</span>
                  <div className="grid grid-cols-3 gap-1 p-0.5 rounded bg-[#0D0F12] border border-white/[0.06] flex-1 max-w-[165px]">
                    {[0.3, 0.5, 0.8].map((dur) => (
                      <button
                        key={dur}
                        type="button"
                        onClick={() =>
                          onUpdateClip(clip.id, { transitionDuration: dur })
                        }
                        className={`py-1 text-[11px] font-mono rounded transition-colors cursor-pointer ${
                          Math.abs((clip.transitionDuration || 0.5) - dur) < 0.05
                            ? "bg-[#1E232D] text-white"
                            : "text-zinc-400 hover:text-zinc-200"
                        }`}
                      >
                        {dur}с
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <hr className="border-white/[0.06]" />

            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-zinc-200">
                Звук при экспорте
              </h3>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={normalizeAudio}
                  onChange={(e) => onChangeNormalizeAudio(e.target.checked)}
                  className="w-3.5 h-3.5 accent-[#F97316] cursor-pointer"
                />
                <span className="text-xs text-zinc-300">
                  Нормализовать громкость (-14 LUFS)
                </span>
              </label>
            </div>
          </>
        )}

        {tab === "subtitles" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={clip.burnCaptions}
                  onChange={(e) =>
                    onUpdateClip(clip.id, { burnCaptions: e.target.checked })
                  }
                  className="w-3.5 h-3.5 accent-[#F97316] cursor-pointer"
                />
                <span className="text-xs font-semibold text-white">
                  Вшивать субтитры в MP4
                </span>
              </label>
            </div>

            {/* Style selector */}
            <div className="space-y-2">
              <span className="block text-[11px] text-zinc-400">
                Стиль оформления
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {SUBTITLE_STYLES.map((st) => {
                  const active = clip.subtitleStyle === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() =>
                        onUpdateClip(clip.id, {
                          burnCaptions: true,
                          subtitleStyle: st.id as SubtitleStyle,
                        })
                      }
                      className={`p-2 rounded border text-left transition-colors cursor-pointer ${
                        active
                          ? "bg-[#1C212B] border-[#F97316]"
                          : "bg-[#0D0F12] border-white/[0.08] hover:border-white/[0.16]"
                      }`}
                    >
                      <div className="text-xs font-semibold text-white">
                        {st.label}
                      </div>
                      <div className="text-[10px] text-zinc-400 mt-0.5">
                        {st.sampleText}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Position & Size */}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <span className="block text-[11px] text-zinc-400 mb-1">
                  Позиция
                </span>
                <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded bg-[#0D0F12] border border-white/[0.06]">
                  {(
                    [
                      ["top", "Верх"],
                      ["center", "Центр"],
                      ["bottom", "Низ"],
                    ] as Array<[CaptionPosition, string]>
                  ).map(([pos, label]) => (
                    <button
                      key={pos}
                      type="button"
                      onClick={() =>
                        onUpdateClip(clip.id, { captionPosition: pos })
                      }
                      className={`py-1 text-[10px] rounded transition-colors cursor-pointer ${
                        clip.captionPosition === pos
                          ? "bg-[#1E232D] text-white"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-[11px] text-zinc-400 mb-1">
                  Размер
                </span>
                <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded bg-[#0D0F12] border border-white/[0.06]">
                  {SUBTITLE_SIZES.map((sz) => (
                    <button
                      key={sz.id}
                      type="button"
                      onClick={() =>
                        onUpdateClip(clip.id, {
                          subtitleSize: sz.id as SubtitleSize,
                        })
                      }
                      className={`py-1 text-[10px] font-mono rounded transition-colors cursor-pointer ${
                        clip.subtitleSize === sz.id
                          ? "bg-[#1E232D] text-white"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {sz.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* AI Transcribe + Import SRT */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleGenerateAiSubtitles}
                disabled={isTranscribing}
                className="h-8 px-2.5 inline-flex items-center justify-center gap-1.5 text-[11px] font-medium text-white bg-[#1C212B] hover:bg-[#242B38] border border-white/[0.1] disabled:opacity-50 rounded transition-colors cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-3 h-3 text-[#F97316]" />
                {isTranscribing ? "Распознавание..." : "Авто-субтитры"}
              </button>

              <label className="h-8 px-2.5 inline-flex items-center justify-center gap-1.5 text-[11px] font-medium text-zinc-200 bg-[#0D0F12] hover:bg-[#191D25] border border-white/[0.1] rounded transition-colors cursor-pointer whitespace-nowrap">
                <FileUp className="w-3 h-3 text-zinc-400" />
                Импорт .srt
                <input
                  type="file"
                  accept=".srt,text/plain"
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleImportSrt(file);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>

            {subError && (
              <div className="p-2 rounded bg-red-500/10 border border-red-500/25 text-[11px] text-red-300 leading-snug">
                {subError}
              </div>
            )}

            <hr className="border-white/[0.06]" />

            {/* Cues list */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-zinc-300">
                  Фразы ({clip.captions.length})
                </span>
                <button
                  type="button"
                  onClick={addCaptionCue}
                  className="inline-flex items-center gap-1 text-[11px] text-[#F97316] hover:text-[#FB923C] cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  Добавить фразу
                </button>
              </div>

              {clip.captions.length === 0 ? (
                <div className="py-4 text-center text-[11px] text-zinc-500">
                  Нет субтитров. Нажмите «Авто-субтитры», загрузите .srt или добавьте фразу вручную.
                </div>
              ) : (
                clip.captions.map((cap, idx) => (
                  <div
                    key={cap.id}
                    className="p-2 rounded bg-[#0D0F12] border border-white/[0.06] space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-zinc-400 tabular-nums">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          max={clipDuration}
                          step={0.5}
                          value={cap.startOffset}
                          onChange={(e) => {
                            const next = [...clip.captions];
                            next[idx] = {
                              ...cap,
                              startOffset: Math.max(
                                0,
                                Number(e.target.value) || 0
                              ),
                            };
                            onUpdateClip(clip.id, { captions: next });
                          }}
                          className="w-12 px-1 py-0.5 bg-[#161920] border border-white/[0.08] rounded text-zinc-200"
                        />
                        <span>–</span>
                        <input
                          type="number"
                          min={0}
                          max={clipDuration}
                          step={0.5}
                          value={cap.endOffset}
                          onChange={(e) => {
                            const next = [...clip.captions];
                            next[idx] = {
                              ...cap,
                              endOffset: Math.min(
                                clipDuration,
                                Math.max(
                                  cap.startOffset + 0.5,
                                  Number(e.target.value) || 1
                                )
                              ),
                            };
                            onUpdateClip(clip.id, { captions: next });
                          }}
                          className="w-12 px-1 py-0.5 bg-[#161920] border border-white/[0.08] rounded text-zinc-200"
                        />
                        <span>с</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (!clip.burnCaptions) {
                              onUpdateClip(clip.id, { burnCaptions: true });
                            }
                            onFocusCue(
                              cap.id,
                              Math.min(
                                clip.endTime - 0.05,
                                clip.startTime + cap.startOffset + 0.05
                              )
                            );
                          }}
                          title="Показать этот субтитр на видео"
                          className="inline-flex items-center gap-1 text-zinc-400 hover:text-[#F97316] cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateClip(clip.id, {
                              captions: clip.captions.filter((c) => c.id !== cap.id),
                            })
                          }
                          aria-label="Удалить субтитр"
                          className="text-zinc-500 hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={cap.text}
                      onFocus={() =>
                        onFocusCue(
                          cap.id,
                          Math.min(
                            clip.endTime - 0.05,
                            clip.startTime + cap.startOffset + 0.05
                          )
                        )
                      }
                      onChange={(e) => {
                        const next = [...clip.captions];
                        next[idx] = { ...cap, text: e.target.value };
                        onUpdateClip(clip.id, { captions: next });
                      }}
                      className="w-full px-2 py-1 text-xs bg-[#161920] text-white border border-white/[0.08] rounded focus:outline-none focus:border-[#F97316]"
                    />
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {tab === "filters" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-zinc-200">
                Цветовые фильтры
              </h2>
              <button
                type="button"
                onClick={() =>
                  onUpdateClip(clip.id, { filter: { ...DEFAULT_FILTER_SETTINGS } })
                }
                className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-white cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Сбросить
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {VIDEO_FILTER_PRESETS.map((preset) => {
                const active = clip.filter.preset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      onUpdateClip(clip.id, {
                        filter: { ...clip.filter, preset: preset.id },
                      })
                    }
                    className={`p-2 rounded border text-left transition-colors cursor-pointer ${
                      active
                        ? "bg-[#1C212B] border-[#F97316]"
                        : "bg-[#0D0F12] border-white/[0.08] hover:border-white/[0.16]"
                    }`}
                  >
                    <div
                      className="h-5 w-full rounded-xs mb-1.5"
                      style={{ background: preset.swatchGradient }}
                    />
                    <div className="text-xs font-semibold text-white">
                      {preset.label}
                    </div>
                    <div className="text-[10px] text-zinc-400 truncate">
                      {preset.description}
                    </div>
                  </button>
                );
              })}
            </div>

            <hr className="border-white/[0.06]" />

            <div className="space-y-3">
              <h3 className="text-xs font-semibold text-zinc-200">
                Тонкая настройка
              </h3>

              <div>
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="text-zinc-400">Яркость</span>
                  <span className="font-mono text-zinc-300 tabular-nums">
                    {clip.filter.brightness > 0
                      ? `+${clip.filter.brightness}%`
                      : `${clip.filter.brightness}%`}
                  </span>
                </div>
                <input
                  type="range"
                  min={-25}
                  max={25}
                  step={1}
                  value={clip.filter.brightness}
                  onChange={(e) =>
                    onUpdateClip(clip.id, {
                      filter: {
                        ...clip.filter,
                        brightness: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="text-zinc-400">Контраст</span>
                  <span className="font-mono text-zinc-300 tabular-nums">
                    {clip.filter.contrast}%
                  </span>
                </div>
                <input
                  type="range"
                  min={75}
                  max={140}
                  step={1}
                  value={clip.filter.contrast}
                  onChange={(e) =>
                    onUpdateClip(clip.id, {
                      filter: {
                        ...clip.filter,
                        contrast: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="text-zinc-400">Насыщенность</span>
                  <span className="font-mono text-zinc-300 tabular-nums">
                    {clip.filter.saturation}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={160}
                  step={1}
                  value={clip.filter.saturation}
                  onChange={(e) =>
                    onUpdateClip(clip.id, {
                      filter: {
                        ...clip.filter,
                        saturation: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full cursor-pointer"
                />
              </div>
            </div>
          </div>
        )}

        {tab === "thumbnails" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-[#F97316]" />
                <h2 className="text-xs font-semibold text-zinc-200">
                  Обложки (Canvas · 3 варианта)
                </h2>
              </div>
              <button
                type="button"
                disabled={isGeneratingThumbs}
                onClick={() => onGenerateThumbnailsForClip(clip)}
                className="inline-flex items-center gap-1 text-[11px] text-[#F97316] hover:text-[#FB923C] disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3 h-3 ${isGeneratingThumbs ? "animate-spin" : ""}`}
                />
                Обновить
              </button>
            </div>

            <div className="space-y-2">
              <label className="block">
                <span className="block text-[11px] text-zinc-400 mb-1">
                  Заголовок на обложке (hook)
                </span>
                <input
                  type="text"
                  value={clip.hook}
                  onChange={(e) =>
                    onUpdateClip(clip.id, { hook: e.target.value })
                  }
                  placeholder="Например: Главный секрет монтажа"
                  className="w-full h-8 px-2.5 text-xs bg-[#0D0F12] text-white border border-white/[0.1] rounded focus:outline-none focus:border-[#F97316]"
                />
              </label>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={isGeneratingThumbs}
                  onClick={() => onGenerateThumbnailsForClip(clip)}
                  className="h-8 px-2 inline-flex items-center justify-center gap-1.5 text-[11px] font-medium text-white bg-[#1C212B] hover:bg-[#242B38] border border-white/[0.1] disabled:opacity-50 rounded transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="w-3 h-3 text-[#F97316]" />
                  3 для клипа
                </button>
                <button
                  type="button"
                  disabled={isGeneratingThumbs || selectedClipsCount === 0}
                  onClick={onGenerateThumbnailsForSelected}
                  className="h-8 px-2 inline-flex items-center justify-center gap-1.5 text-[11px] font-medium text-zinc-200 bg-[#0D0F12] hover:bg-[#191D25] border border-white/[0.1] disabled:opacity-50 rounded transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Layers className="w-3 h-3 text-zinc-400" />
                  Выбранные ({selectedClipsCount})
                </button>
              </div>

              {thumbProgressText && (
                <div className="text-[11px] text-zinc-400 font-mono">
                  {thumbProgressText}
                </div>
              )}

              {thumbError && (
                <div className="p-2 rounded bg-red-500/10 border border-red-500/25 text-[11px] text-red-300 leading-snug">
                  {thumbError}
                </div>
              )}
            </div>

            {/* Active Clip 3 Variants */}
            <div className="space-y-2.5">
              {(thumbnailsByClip[clip.id] || []).length === 0 ? (
                <div className="py-5 px-3 text-center rounded bg-[#0D0F12] border border-white/[0.06] text-[11px] text-zinc-500">
                  {isGeneratingThumbs
                    ? "Создаём 3 обложки из ключевых кадров..."
                    : "Нажмите «3 для клипа», чтобы автоматически создать 3 варианта обложек."}
                </div>
              ) : (
                (thumbnailsByClip[clip.id] || []).map((thumb) => {
                  const isChosen =
                    (selectedThumbByClip[clip.id] ||
                      thumbnailsByClip[clip.id]?.[0]?.id) === thumb.id;
                  return (
                    <div
                      key={thumb.id}
                      onClick={() => onSelectThumbnail(clip.id, thumb.id)}
                      className={`rounded-md border overflow-hidden cursor-pointer transition-colors ${
                        isChosen
                          ? "bg-[#1C212B] border-[#F97316]"
                          : "bg-[#0D0F12] border-white/[0.08] hover:border-white/[0.2]"
                      }`}
                    >
                      <div className="px-2.5 py-1.5 flex items-center justify-between gap-2 border-b border-white/[0.06]">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {isChosen && (
                            <Check className="w-3 h-3 text-[#F97316] shrink-0" />
                          )}
                          <span className="text-[11px] font-semibold text-white truncate">
                            {thumb.variantIndex}. {thumb.variantName}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[10px] font-mono text-zinc-400 tabular-nums">
                            @{formatTimecode(thumb.keyframeTime, true)}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const safeName = clip.title
                                .replace(/[^\p{L}\p{N}_-]+/gu, "_")
                                .replace(/^_+|_+$/g, "");
                              downloadThumbnailPng(
                                thumb.dataUrl,
                                `${safeName || "clip"}_cover_${thumb.variantIndex}.png`
                              );
                            }}
                            title="Скачать PNG"
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/[0.06] hover:bg-[#F97316] text-[10px] font-medium text-zinc-200 hover:text-white transition-colors cursor-pointer"
                          >
                            <Download className="w-2.5 h-2.5" />
                            PNG
                          </button>
                        </div>
                      </div>
                      <div className="p-2 flex justify-center bg-black/50">
                        <img
                          src={thumb.dataUrl}
                          alt={`${clip.title} — ${thumb.variantName}`}
                          className="max-h-44 w-auto rounded-xs object-contain"
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Other Selected Clips' Generated 3 Variants */}
            {allClips.some(
              (c) =>
                c.selected &&
                c.id !== clip.id &&
                (thumbnailsByClip[c.id]?.length ?? 0) > 0
            ) && (
              <>
                <hr className="border-white/[0.06]" />
                <div className="space-y-3">
                  <div className="text-[11px] font-semibold text-zinc-300">
                    Другие выбранные клипы
                  </div>
                  {allClips
                    .filter(
                      (c) =>
                        c.selected &&
                        c.id !== clip.id &&
                        (thumbnailsByClip[c.id]?.length ?? 0) > 0
                    )
                    .map((other) => {
                      const thumbs = thumbnailsByClip[other.id] || [];
                      return (
                        <div
                          key={other.id}
                          className="p-2 rounded bg-[#0D0F12] border border-white/[0.06] space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => onSelectClip(other.id)}
                              className="text-[11px] font-medium text-zinc-200 hover:text-[#F97316] truncate text-left cursor-pointer"
                            >
                              {other.title}
                            </button>
                            <span className="text-[10px] font-mono text-zinc-500 shrink-0">
                              3 вар.
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-1.5">
                            {thumbs.map((t) => (
                              <div
                                key={t.id}
                                className="group relative rounded overflow-hidden border border-white/[0.08] bg-black"
                              >
                                <img
                                  src={t.dataUrl}
                                  alt={t.variantName}
                                  onClick={() => {
                                    onSelectClip(other.id);
                                    onSelectThumbnail(other.id, t.id);
                                  }}
                                  className="w-full h-20 object-cover cursor-pointer"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    const safeName = other.title
                                      .replace(/[^\p{L}\p{N}_-]+/gu, "_")
                                      .replace(/^_+|_+$/g, "");
                                    downloadThumbnailPng(
                                      t.dataUrl,
                                      `${safeName || "clip"}_cover_${t.variantIndex}.png`
                                    );
                                  }}
                                  title={`Скачать ${t.variantName}`}
                                  className="absolute right-1 bottom-1 p-1 rounded bg-black/80 hover:bg-[#F97316] text-white opacity-90 cursor-pointer"
                                >
                                  <Download className="w-2.5 h-2.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Export Settings & Actions Footer */}
      <div className="p-4 border-t border-white/[0.08] bg-[#111318] space-y-2.5">
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="block text-[10px] text-zinc-400 mb-1">
              Разрешение
            </span>
            <select
              value={quality}
              onChange={(e) => onChangeQuality(e.target.value as QualityPreset)}
              className="w-full h-7 px-2 text-[11px] bg-[#0D0F12] text-white border border-white/[0.1] rounded focus:outline-none focus:border-[#F97316]"
            >
              {QUALITY_PRESET_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.shortLabel}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="block text-[10px] text-zinc-400 mb-1">
              Формат файла
            </span>
            <select
              value={exportFormat}
              onChange={(e) =>
                onChangeExportFormat(e.target.value as ExportFormat)
              }
              className="w-full h-7 px-2 text-[11px] bg-[#0D0F12] text-white border border-white/[0.1] rounded focus:outline-none focus:border-[#F97316]"
            >
              {EXPORT_FORMAT_OPTIONS.map((fmt) => (
                <option key={fmt.id} value={fmt.id}>
                  {fmt.label} · {fmt.codecLabel}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div>
          <div className="flex items-center justify-between text-[10px] text-zinc-400 mb-1">
            <span>Сжатие и битрейт</span>
            <span className="font-mono text-zinc-300 tabular-nums">
              {(() => {
                const dims = resolveExportDimensions(
                  quality,
                  clip.aspectRatio || "9:16"
                );
                const estBytes = estimateExportBytes(
                  clipDuration,
                  quality,
                  compression,
                  exportFormat,
                  clip.aspectRatio || "9:16"
                );
                return `${dims.width}×${dims.height} · ~${formatBytes(estBytes)}`;
              })()}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1 p-0.5 rounded bg-[#0D0F12] border border-white/[0.06]">
            {COMPRESSION_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                title={opt.description}
                onClick={() => onChangeCompression(opt.id)}
                className={`py-1 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                  compression === opt.id
                    ? "bg-[#1E232D] text-white"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onExportClip(clip)}
          className="w-full h-9 flex items-center justify-center gap-2 text-xs font-semibold text-white bg-[#F97316] hover:bg-[#EA580C] rounded-md transition-colors cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Экспортировать клип ({exportFormat.toUpperCase()})
        </button>

        {selectedClipsCount > 1 && (
          <button
            type="button"
            onClick={onExportSelected}
            className="w-full h-8 flex items-center justify-center gap-2 text-xs font-medium text-zinc-200 bg-[#1C2028] hover:bg-[#252A35] border border-white/[0.08] rounded-md transition-colors cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5" />
            Экспортировать выбранные ({selectedClipsCount})
          </button>
        )}
      </div>
    </aside>
  );
}
