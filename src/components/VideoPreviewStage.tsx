import { useEffect, useRef, useState } from "react";
import {
  Pause,
  Play,
  Repeat,
  RotateCcw,
  RotateCw,
  Smartphone,
  Monitor,
  Volume2,
  VolumeX,
  Eye,
} from "lucide-react";
import type { ClipSegment, VideoAsset } from "../types";
import {
  buildCssVideoFilter,
  DEFAULT_FILTER_SETTINGS,
  VIDEO_FILTER_PRESETS,
} from "../utils/filters";
import { formatTimecode } from "../utils/time";

interface VideoPreviewStageProps {
  video: VideoAsset;
  activeClip: ClipSegment | null;
  currentTime: number;
  isPlaying: boolean;
  loopClip: boolean;
  inspectorTab?: "frame" | "subtitles" | "filters" | "thumbnails";
  focusedCueId?: string | null;
  onTimeUpdate: (time: number) => void;
  onPlayStateChange: (playing: boolean) => void;
  onToggleLoop: () => void;
  onSeekRequest: (time: number) => void;
  seekTrigger: { time: number; seq: number } | null;
}

type SafeZoneMode = "none" | "tiktok" | "shorts";

export function VideoPreviewStage({
  video,
  activeClip,
  currentTime,
  isPlaying,
  loopClip,
  inspectorTab = "frame",
  focusedCueId = null,
  onTimeUpdate,
  onPlayStateChange,
  onToggleLoop,
  onSeekRequest,
  seekTrigger,
}: VideoPreviewStageProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const bgVideoRef = useRef<HTMLVideoElement | null>(null);
  const [aspectView, setAspectView] = useState<"clip" | "source">("clip");
  const [safeZone, setSafeZone] = useState<SafeZoneMode>("none");
  const [isMuted, setIsMuted] = useState(false);

  const videoSrc = video.localPreviewUrl || video.streamUrl;

  useEffect(() => {
    if (!seekTrigger || !videoRef.current) return;
    videoRef.current.currentTime = seekTrigger.time;
    if (bgVideoRef.current) {
      bgVideoRef.current.currentTime = seekTrigger.time;
    }
  }, [seekTrigger]);

  useEffect(() => {
    const v = videoRef.current;
    const bg = bgVideoRef.current;
    if (!v) return;
    if (isPlaying) {
      v.play().catch(() => onPlayStateChange(false));
      if (bg) bg.play().catch(() => {});
    } else {
      v.pause();
      if (bg) bg.pause();
    }
  }, [isPlaying, onPlayStateChange]);

  const handleTimeUpdate = () => {
    const v = videoRef.current;
    if (!v) return;
    const t = v.currentTime;

    if (
      bgVideoRef.current &&
      Math.abs(bgVideoRef.current.currentTime - t) > 0.15
    ) {
      bgVideoRef.current.currentTime = t;
    }

    if (activeClip && loopClip && isPlaying && t >= activeClip.endTime) {
      v.currentTime = activeClip.startTime;
      if (bgVideoRef.current) {
        bgVideoRef.current.currentTime = activeClip.startTime;
      }
      onTimeUpdate(activeClip.startTime);
      return;
    }

    onTimeUpdate(t);
  };

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (!isPlaying && activeClip) {
      if (v.currentTime < activeClip.startTime || v.currentTime >= activeClip.endTime) {
        v.currentTime = activeClip.startTime;
        if (bgVideoRef.current) bgVideoRef.current.currentTime = activeClip.startTime;
      }
    }
    onPlayStateChange(!isPlaying);
  };

  const relTime = activeClip ? currentTime - activeClip.startTime : -1;
  const activeCaption = (() => {
    if (!activeClip) return null;
    const showInStage = activeClip.burnCaptions || inspectorTab === "subtitles";
    if (!showInStage) return null;

    const inClipRange = relTime >= -0.05 && currentTime <= activeClip.endTime + 0.05;
    if (inClipRange) {
      const exactMatch = activeClip.captions.find(
        (c) => relTime >= c.startOffset && relTime <= c.endOffset
      );
      if (exactMatch) return exactMatch;
    }

    // Direct segment preview while paused or editing subtitles
    if (!isPlaying || inspectorTab === "subtitles") {
      if (focusedCueId) {
        const focused = activeClip.captions.find((c) => c.id === focusedCueId);
        if (focused) return focused;
      }
      if (activeClip.captions.length > 0 && (inspectorTab === "subtitles" || inClipRange)) {
        const clampedRel = Math.max(0, relTime);
        const nearest = [...activeClip.captions].sort((a, b) => {
          const da = Math.abs((a.startOffset + a.endOffset) / 2 - clampedRel);
          const db = Math.abs((b.startOffset + b.endOffset) / 2 - clampedRel);
          return da - db;
        })[0];
        if (nearest && (inspectorTab === "subtitles" || Math.abs(nearest.startOffset - clampedRel) <= 1.2)) {
          return nearest;
        }
      }
      if (inspectorTab === "subtitles" && activeClip.captions.length === 0) {
        return {
          id: "__preview__",
          startOffset: 0,
          endOffset: 3,
          text: activeClip.hook?.trim() || "Пример текста субтитров",
        };
      }
    }

    return null;
  })();

  const clipAspect = activeClip?.aspectRatio ?? "9:16";
  const framing = activeClip?.framing ?? "crop";
  const focusX = activeClip?.focusX ?? 50;
  const zoom = activeClip?.zoom ?? 1;
  const captionPos = activeClip?.captionPosition ?? "bottom";
  const subtitleStyle = activeClip?.subtitleStyle ?? "classic";
  const subtitleSize = activeClip?.subtitleSize ?? "medium";
  const filterSettings = activeClip?.filter ?? DEFAULT_FILTER_SETTINGS;
  const cssVideoFilter = buildCssVideoFilter(filterSettings);

  const stageAspectClass =
    clipAspect === "16:9"
      ? "w-full max-w-2xl aspect-video"
      : clipAspect === "1:1"
      ? "h-full max-h-[480px] aspect-square"
      : clipAspect === "4:5"
      ? "h-full max-h-[520px] aspect-[4/5]"
      : "h-full max-h-[540px] aspect-[9/16]";

  const transitionType = activeClip?.transition ?? "cut";
  const clipDur = activeClip
    ? Math.max(1, activeClip.endTime - activeClip.startTime)
    : 1;
  const transDur = Math.min(
    clipDur / 2.2,
    activeClip?.transitionDuration ?? 0.5
  );
  let transitionOpacity = 1;
  let transitionTranslateX = 0;

  if (
    activeClip &&
    transitionType !== "cut" &&
    relTime >= 0 &&
    currentTime <= activeClip.endTime
  ) {
    const timeLeft = activeClip.endTime - currentTime;
    if (relTime < transDur) {
      const p = Math.max(0, Math.min(1, relTime / transDur));
      if (transitionType === "fade") transitionOpacity = p;
      if (transitionType === "wipe") transitionTranslateX = -(1 - p) * 100;
    } else if (timeLeft < transDur) {
      const p = Math.max(0, Math.min(1, (transDur - timeLeft) / transDur));
      if (transitionType === "fade") transitionOpacity = 1 - p;
      if (transitionType === "wipe") transitionTranslateX = p * 100;
    }
  }
  const activeFilterLabel =
    VIDEO_FILTER_PRESETS.find((f) => f.id === filterSettings.preset)?.label ||
    "Оригинал";

  const sizeClass =
    subtitleSize === "small"
      ? "text-xs"
      : subtitleSize === "large"
      ? "text-lg"
      : "text-sm";

  const renderStyledCaption = () => {
    if (!activeCaption) return null;

    if (subtitleStyle === "karaoke") {
      const words = activeCaption.text.trim().split(/\s+/).filter(Boolean);
      const span = Math.max(0.2, activeCaption.endOffset - activeCaption.startOffset);
      const effectiveRel =
        relTime >= activeCaption.startOffset && relTime <= activeCaption.endOffset
          ? relTime
          : activeCaption.startOffset + span * 0.55;
      const progress = Math.max(
        0,
        Math.min(1, (effectiveRel - activeCaption.startOffset) / span)
      );
      const activeWordCount = Math.max(1, Math.ceil(progress * words.length));

      return (
        <div
          className={`px-2 py-1 text-center font-extrabold leading-snug tracking-tight max-w-[92%] ${sizeClass}`}
          style={{
            textShadow: "0 2px 6px rgba(0,0,0,0.95), 0 0 2px rgba(0,0,0,1)",
          }}
        >
          {words.map((word, idx) => (
            <span
              key={idx}
              className={idx < activeWordCount ? "text-[#F97316]" : "text-white"}
            >
              {word}
              {idx < words.length - 1 ? " " : ""}
            </span>
          ))}
        </div>
      );
    }

    if (subtitleStyle === "boxed") {
      return (
        <div
          className={`px-3 py-1.5 rounded bg-black/85 text-white text-center font-bold leading-snug tracking-tight max-w-[90%] ${sizeClass}`}
        >
          {activeCaption.text}
        </div>
      );
    }

    if (subtitleStyle === "highlight") {
      return (
        <div
          className={`px-2 py-1 text-[#FACC15] text-center font-extrabold leading-snug tracking-tight max-w-[92%] ${sizeClass}`}
          style={{
            textShadow:
              "0 2px 0 #000, 0 -2px 0 #000, 2px 0 0 #000, -2px 0 0 #000, 0 4px 8px rgba(0,0,0,0.9)",
          }}
        >
          {activeCaption.text}
        </div>
      );
    }

    if (subtitleStyle === "neon") {
      return (
        <div
          className={`px-2 py-1 text-white text-center font-bold leading-snug tracking-tight max-w-[92%] ${sizeClass}`}
          style={{
            textShadow:
              "0 0 8px rgba(34, 185, 242, 0.95), 0 0 18px rgba(34, 185, 242, 0.7), 0 1px 2px #000",
          }}
        >
          {activeCaption.text}
        </div>
      );
    }

    if (subtitleStyle === "gradient_pill") {
      return (
        <div
          className={`px-3.5 py-1.5 rounded-md bg-gradient-to-r from-[#F97316] to-[#EA580C] text-white text-center font-extrabold leading-snug tracking-tight max-w-[90%] shadow-lg ${sizeClass}`}
        >
          {activeCaption.text}
        </div>
      );
    }

    if (subtitleStyle === "minimal_upper") {
      return (
        <div
          className={`px-2 py-1 text-zinc-100 text-center font-semibold uppercase leading-snug tracking-[0.14em] max-w-[92%] ${sizeClass}`}
          style={{
            textShadow: "0 2px 6px rgba(0,0,0,0.9)",
          }}
        >
          {activeCaption.text}
        </div>
      );
    }

    if (subtitleStyle === "outline_bold") {
      return (
        <div
          className={`px-2 py-1 text-white text-center font-black leading-snug tracking-tight max-w-[92%] ${sizeClass}`}
          style={{
            WebkitTextStroke: "2px #000000",
            paintOrder: "stroke fill",
            textShadow: "0 3px 0 #000, 0 5px 10px rgba(0,0,0,0.9)",
          }}
        >
          {activeCaption.text}
        </div>
      );
    }

    if (subtitleStyle === "red_alert") {
      return (
        <div
          className={`px-3.5 py-1.5 rounded bg-[#DC2626] text-white text-center font-extrabold leading-snug tracking-tight max-w-[90%] shadow-lg ${sizeClass}`}
        >
          {activeCaption.text}
        </div>
      );
    }

    // classic
    return (
      <div
        className={`px-2 py-1 text-white text-center font-bold leading-snug tracking-tight max-w-[92%] ${sizeClass}`}
        style={{
          textShadow: "0 2px 5px rgba(0,0,0,0.95), 0 0 2px rgba(0,0,0,1)",
        }}
      >
        {activeCaption.text}
      </div>
    );
  };

  return (
    <section className="flex-1 min-w-0 bg-[#0D0F12] flex flex-col min-h-0">
      {/* Stage Top Toolbar */}
      <div className="h-11 shrink-0 px-5 border-b border-white/[0.06] flex items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-0.5 rounded bg-[#14171C] border border-white/[0.06]">
          <button
            type="button"
            onClick={() => setAspectView("clip")}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
              aspectView === "clip"
                ? "bg-[#222732] text-white"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            {clipAspect} Формат клипа
          </button>
          <button
            type="button"
            onClick={() => setAspectView("source")}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
              aspectView === "source"
                ? "bg-[#222732] text-white"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
            Исходный кадр
          </button>
        </div>

        <div className="flex items-center gap-3 text-xs text-zinc-400">
          {filterSettings.preset !== "none" && (
            <span className="text-zinc-300 font-mono text-[11px] whitespace-nowrap">
              Фильтр: {activeFilterLabel}
            </span>
          )}
          <div className="flex items-center gap-2">
            <Eye className="w-3.5 h-3.5 text-zinc-500" />
            <span className="whitespace-nowrap">Зоны:</span>
            <select
              value={safeZone}
              onChange={(e) => setSafeZone(e.target.value as SafeZoneMode)}
              aria-label="Безопасные зоны платформы"
              className="h-7 px-2 text-xs bg-[#14171C] text-zinc-200 border border-white/[0.08] rounded focus:outline-none focus:border-[#F97316]"
            >
              <option value="none">Выкл.</option>
              <option value="tiktok">TikTok</option>
              <option value="shorts">Shorts</option>
            </select>
          </div>
        </div>
      </div>

      {/* Video Canvas */}
      <div className="flex-1 min-h-0 flex items-center justify-center p-5 overflow-hidden">
        {aspectView === "clip" ? (
          <div
            className={`relative ${stageAspectClass} rounded-lg overflow-hidden bg-black border border-white/[0.1] shadow-2xl`}
          >
            <div
              className="relative w-full h-full"
              style={{
                opacity: transitionOpacity,
                transform:
                  transitionTranslateX !== 0
                    ? `translateX(${transitionTranslateX.toFixed(2)}%)`
                    : undefined,
              }}
            >
              {framing === "blur" && (
                <video
                  ref={bgVideoRef}
                  src={videoSrc}
                  muted
                  playsInline
                  preload="auto"
                  className="absolute inset-0 w-full h-full object-cover scale-110 blur-xl brightness-75 pointer-events-none"
                />
              )}

              <video
                ref={videoRef}
                src={videoSrc}
                muted={isMuted}
                playsInline
                preload="auto"
                onTimeUpdate={handleTimeUpdate}
                onEnded={() => onPlayStateChange(false)}
                onClick={togglePlay}
                className={`relative z-10 w-full h-full cursor-pointer ${
                  framing === "crop" ? "object-cover" : "object-contain"
                }`}
                style={{
                  filter: cssVideoFilter || undefined,
                  ...(framing === "crop"
                    ? {
                        objectPosition: `${focusX}% center`,
                        transform: `scale(${zoom})`,
                        transformOrigin: `${focusX}% center`,
                      }
                    : {}),
                }}
              />
            </div>

            {/* Live Caption Overlay */}
            {activeCaption && (
              <div
                className={`absolute inset-x-3 z-20 pointer-events-none flex justify-center ${
                  captionPos === "top"
                    ? "top-12"
                    : captionPos === "center"
                    ? "top-1/2 -translate-y-1/2"
                    : "bottom-20"
                }`}
              >
                {renderStyledCaption()}
              </div>
            )}

            {/* Platform Safe Zone Guides */}
            {safeZone !== "none" && (
              <div className="absolute inset-0 z-30 pointer-events-none border border-[#F97316]/30">
                <div className="absolute right-2 bottom-24 w-10 h-44 rounded border border-dashed border-amber-400/60 bg-amber-400/10 flex items-center justify-center">
                  <span className="text-[9px] font-mono text-amber-200 -rotate-90 whitespace-nowrap">
                    Кнопки
                  </span>
                </div>
                <div className="absolute inset-x-3 bottom-3 h-16 rounded border border-dashed border-amber-400/60 bg-amber-400/10 flex items-center justify-center">
                  <span className="text-[10px] font-mono text-amber-200">
                    {safeZone === "tiktok" ? "Описание TikTok" : "Заголовок Shorts"}
                  </span>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="relative w-full max-w-2xl aspect-video rounded-lg overflow-hidden bg-black border border-white/[0.1]">
            <video
              ref={videoRef}
              src={videoSrc}
              muted={isMuted}
              playsInline
              preload="auto"
              onTimeUpdate={handleTimeUpdate}
              onEnded={() => onPlayStateChange(false)}
              onClick={togglePlay}
              className="w-full h-full object-contain cursor-pointer"
              style={{ filter: cssVideoFilter || undefined }}
            />
            {activeCaption && (
              <div
                className={`absolute inset-x-4 z-20 pointer-events-none flex justify-center ${
                  captionPos === "top"
                    ? "top-8"
                    : captionPos === "center"
                    ? "top-1/2 -translate-y-1/2"
                    : "bottom-10"
                }`}
              >
                {renderStyledCaption()}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Transport Controls */}
      <div className="h-12 shrink-0 px-5 border-t border-white/[0.06] bg-[#111318] flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onSeekRequest(Math.max(0, currentTime - 1))}
            title="Назад на 1 сек"
            className="p-1.5 text-zinc-300 hover:text-white hover:bg-white/[0.06] rounded transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={togglePlay}
            className="w-8 h-8 flex items-center justify-center rounded-full bg-[#F97316] hover:bg-[#EA580C] text-white transition-colors cursor-pointer"
            aria-label={isPlaying ? "Пауза" : "Воспроизвести"}
          >
            {isPlaying ? (
              <Pause className="w-4 h-4" />
            ) : (
              <Play className="w-4 h-4 ml-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onSeekRequest(Math.min(video.duration, currentTime + 1))}
            title="Вперёд на 1 сек"
            className="p-1.5 text-zinc-300 hover:text-white hover:bg-white/[0.06] rounded transition-colors cursor-pointer"
          >
            <RotateCw className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onToggleLoop}
            title="Зациклить выбранный фрагмент"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded transition-colors cursor-pointer whitespace-nowrap ${
              loopClip
                ? "bg-[#F97316]/15 text-[#F97316] border border-[#F97316]/40"
                : "text-zinc-400 hover:text-zinc-200 border border-transparent"
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
            Повтор клипа
          </button>
        </div>

        <div className="font-mono text-xs tabular-nums text-zinc-300">
          <span className="text-white">{formatTimecode(currentTime, true)}</span>
          <span className="text-zinc-500 mx-1.5">/</span>
          <span className="text-zinc-400">{formatTimecode(video.duration, true)}</span>
        </div>

        <button
          type="button"
          onClick={() => setIsMuted((prev) => !prev)}
          aria-label={isMuted ? "Включить звук" : "Выключить звук"}
          className="p-1.5 text-zinc-300 hover:text-white hover:bg-white/[0.06] rounded transition-colors cursor-pointer"
        >
          {isMuted ? (
            <VolumeX className="w-4 h-4 text-zinc-500" />
          ) : (
            <Volume2 className="w-4 h-4" />
          )}
        </button>
      </div>
    </section>
  );
}
