import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Flag,
  Plus,
  Scissors,
  SplitSquareHorizontal,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type {
  ClipSegment,
  MarkerColor,
  TimelineMarker,
  VideoAsset,
} from "../types";
import { CLIP_TRACK_COLORS, formatTimecode } from "../utils/time";

export const MARKER_COLOR_MAP: Record<
  MarkerColor,
  { hex: string; label: string }
> = {
  orange: { hex: "#F97316", label: "Оранжевый" },
  blue: { hex: "#3B82F6", label: "Синий" },
  green: { hex: "#10B981", label: "Зелёный" },
  yellow: { hex: "#EAB308", label: "Жёлтый" },
  pink: { hex: "#EC4899", label: "Розовый" },
  cyan: { hex: "#06B6D4", label: "Бирюзовый" },
};

const MARKER_COLOR_ORDER: MarkerColor[] = [
  "orange",
  "blue",
  "green",
  "yellow",
  "pink",
  "cyan",
];

interface TimelineDockProps {
  video: VideoAsset;
  clips: ClipSegment[];
  markers: TimelineMarker[];
  activeClipId: string | null;
  currentTime: number;
  canSplitAtPlayhead: boolean;
  onSeek: (time: number) => void;
  onSelectClip: (clipId: string) => void;
  onUpdateClipRange: (clipId: string, startTime: number, endTime: number) => void;
  onAddClipAtPlayhead: () => void;
  onSplitAtPlayhead: () => void;
  onSplitByMarkers: () => void;
  onAddMarker: (color: MarkerColor, atTime?: number) => string | null;
  onUpdateMarker: (markerId: string, patch: Partial<TimelineMarker>) => void;
  onDeleteMarker: (markerId: string) => void;
}

export function TimelineDock({
  video,
  clips,
  markers,
  activeClipId,
  currentTime,
  canSplitAtPlayhead,
  onSeek,
  onSelectClip,
  onUpdateClipRange,
  onAddClipAtPlayhead,
  onSplitAtPlayhead,
  onSplitByMarkers,
  onAddMarker,
  onUpdateMarker,
  onDeleteMarker,
}: TimelineDockProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const waveformCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const waveformBoxRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [activeColor, setActiveColor] = useState<MarkerColor>("orange");
  const [selectedMarkerId, setSelectedMarkerId] = useState<string | null>(null);
  const [showMarkerPanel, setShowMarkerPanel] = useState(false);
  const [hoverWave, setHoverWave] = useState<{
    time: number;
    pct: number;
    amp: number;
  } | null>(null);

  const sortedMarkers = useMemo(
    () => [...markers].sort((a, b) => a.time - b.time),
    [markers]
  );

  const selectedMarker =
    sortedMarkers.find((m) => m.id === selectedMarkerId) || null;

  const timeFromClientX = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return Math.round(ratio * video.duration * 10) / 10;
  };

  const startScrub = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    onSeek(timeFromClientX(e.clientX));
    const onMove = (ev: PointerEvent) => {
      onSeek(timeFromClientX(ev.clientX));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const startHandleDrag = (
    e: React.PointerEvent,
    clip: ClipSegment,
    edge: "start" | "end"
  ) => {
    e.stopPropagation();
    const onMove = (ev: PointerEvent) => {
      const t = timeFromClientX(ev.clientX);
      if (edge === "start") {
        const clamped = Math.max(0, Math.min(clip.endTime - 1.5, t));
        onUpdateClipRange(clip.id, clamped, clip.endTime);
      } else {
        const clamped = Math.min(video.duration, Math.max(clip.startTime + 1.5, t));
        onUpdateClipRange(clip.id, clip.startTime, clamped);
      }
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const startClipMove = (e: React.PointerEvent, clip: ClipSegment) => {
    e.stopPropagation();
    onSelectClip(clip.id);
    const originTime = timeFromClientX(e.clientX);
    const clipLen = clip.endTime - clip.startTime;
    let moved = false;

    const onMove = (ev: PointerEvent) => {
      const currentT = timeFromClientX(ev.clientX);
      const delta = currentT - originTime;
      if (Math.abs(delta) > 0.2) moved = true;
      if (!moved) return;
      const nextStart = Math.max(
        0,
        Math.min(
          video.duration - clipLen,
          Math.round((clip.startTime + delta) * 10) / 10
        )
      );
      const nextEnd = Math.round((nextStart + clipLen) * 10) / 10;
      onUpdateClipRange(clip.id, nextStart, nextEnd);
    };
    const onUp = () => {
      if (!moved) {
        onSeek(clip.startTime);
      }
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const startMarkerDrag = (e: React.PointerEvent, marker: TimelineMarker) => {
    e.stopPropagation();
    setSelectedMarkerId(marker.id);
    const startX = e.clientX;
    let dragged = false;

    const onMove = (ev: PointerEvent) => {
      if (Math.abs(ev.clientX - startX) > 3) {
        dragged = true;
      }
      if (!dragged) return;
      const nextTime = timeFromClientX(ev.clientX);
      onUpdateMarker(marker.id, { time: nextTime });
    };
    const onUp = () => {
      if (!dragged) {
        onSeek(marker.time);
      }
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const jumpToAdjacentMarker = (dir: -1 | 1) => {
    if (sortedMarkers.length === 0) return;
    if (dir === -1) {
      const prev = [...sortedMarkers]
        .reverse()
        .find((m) => m.time < currentTime - 0.15);
      const target = prev || sortedMarkers[sortedMarkers.length - 1];
      setSelectedMarkerId(target.id);
      onSeek(target.time);
    } else {
      const next = sortedMarkers.find((m) => m.time > currentTime + 0.15);
      const target = next || sortedMarkers[0];
      setSelectedMarkerId(target.id);
      onSeek(target.time);
    }
  };

  const handlePlaceMarker = () => {
    const newId = onAddMarker(activeColor);
    if (newId) {
      setSelectedMarkerId(newId);
    }
  };

  const ticksCount = Math.min(14, Math.max(5, Math.round(6 * zoom)));
  const playheadPct = video.duration > 0 ? (currentTime / video.duration) * 100 : 0;

  useEffect(() => {
    const canvas = waveformCanvasRef.current;
    const container = waveformBoxRef.current;
    if (!canvas || !container) return;

    const drawWaveform = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(100, Math.floor(rect.width));
      const height = Math.max(32, Math.floor(rect.height));
      const dpr = window.devicePixelRatio || 1;

      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const midY = height / 2;

      // Subtle center zero-line
      ctx.fillStyle = "rgba(255, 255, 255, 0.07)";
      ctx.fillRect(0, Math.floor(midY), width, 1);

      const data = video.waveform;
      if (!data || data.length === 0) return;

      const barStep = 3;
      const barWidth = 2;
      const totalBars = Math.max(1, Math.floor(width / barStep));
      const playedRatio = video.duration > 0 ? currentTime / video.duration : 0;

      for (let i = 0; i < totalBars; i++) {
        const ratio = i / totalBars;
        const samplePos = ratio * (data.length - 1);
        const idx0 = Math.floor(samplePos);
        const idx1 = Math.min(data.length - 1, idx0 + 1);
        const frac = samplePos - idx0;
        const amp = data[idx0] * (1 - frac) + data[idx1] * frac;

        const isPlayed = ratio <= playedRatio;
        const isPause = amp < 0.14;
        const isPeak = amp >= 0.6;

        if (isPause) {
          ctx.fillStyle = isPlayed
            ? "rgba(100, 116, 139, 0.45)"
            : "rgba(51, 65, 85, 0.45)";
        } else if (isPeak) {
          ctx.fillStyle = isPlayed ? "#FB923C" : "#F97316";
        } else {
          ctx.fillStyle = isPlayed ? "#CBD5E1" : "#64748B";
        }

        const barH = isPause
          ? 2
          : Math.max(4, Math.round(amp * (height - 8)));
        const x = i * barStep;
        const y = Math.round(midY - barH / 2);
        ctx.fillRect(x, y, barWidth, barH);
      }
    };

    drawWaveform();
    const ro = new ResizeObserver(drawWaveform);
    ro.observe(container);
    return () => ro.disconnect();
  }, [video.waveform, video.duration, currentTime, zoom]);

  const handleWaveformHover = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = waveformBoxRef.current;
    if (!box || video.waveform.length === 0) return;
    const rect = box.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const idx = Math.min(
      video.waveform.length - 1,
      Math.max(0, Math.round(ratio * (video.waveform.length - 1)))
    );
    setHoverWave({
      time: Math.round(ratio * video.duration * 10) / 10,
      pct: ratio * 100,
      amp: video.waveform[idx] ?? 0,
    });
  };

  return (
    <section className="relative h-[200px] shrink-0 border-t border-white/[0.08] bg-[#111318] flex flex-col">
      {/* Floating Marker Navigator & Editor Popover */}
      {showMarkerPanel && (
        <div className="absolute right-4 bottom-[204px] z-40 w-[340px] max-h-[280px] flex flex-col rounded-lg border border-white/[0.12] bg-[#161922] shadow-2xl overflow-hidden">
          <div className="px-3 py-2 border-b border-white/[0.08] flex items-center justify-between bg-[#12151C]">
            <span className="text-xs font-semibold text-white">
              Маркеры событий ({sortedMarkers.length})
            </span>
            <button
              type="button"
              onClick={() => setShowMarkerPanel(false)}
              aria-label="Закрыть панель маркеров"
              className="p-1 text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-white/[0.06]">
            {sortedMarkers.length === 0 ? (
              <div className="p-4 text-center text-xs text-zinc-400">
                Поставьте маркер кнопкой «Маркер» или клавишей M, чтобы быстро переходить к нужным событиям.
              </div>
            ) : (
              sortedMarkers.map((m) => {
                const isSelected = m.id === selectedMarkerId;
                const hex = MARKER_COLOR_MAP[m.color].hex;
                return (
                  <div
                    key={m.id}
                    className={`px-3 py-2 flex items-center gap-2 transition-colors ${
                      isSelected ? "bg-[#1F2430]" : "hover:bg-white/[0.03]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedMarkerId(m.id);
                        onSeek(m.time);
                      }}
                      title="Перейти к маркеру"
                      className="flex items-center gap-2 shrink-0 text-left cursor-pointer"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: hex }}
                      />
                      <span className="text-[11px] font-mono tabular-nums text-zinc-200 hover:text-[#F97316]">
                        {formatTimecode(m.time, true)}
                      </span>
                    </button>

                    <input
                      type="text"
                      value={m.label}
                      onChange={(e) =>
                        onUpdateMarker(m.id, { label: e.target.value })
                      }
                      placeholder="Событие..."
                      className="flex-1 min-w-0 px-2 py-0.5 text-xs bg-[#0D0F12] text-white border border-white/[0.08] rounded focus:outline-none focus:border-[#F97316]"
                    />

                    <div className="flex items-center gap-1 shrink-0">
                      {MARKER_COLOR_ORDER.map((col) => (
                        <button
                          key={col}
                          type="button"
                          onClick={() => onUpdateMarker(m.id, { color: col })}
                          aria-label={MARKER_COLOR_MAP[col].label}
                          className={`w-2.5 h-2.5 rounded-full cursor-pointer transition-transform ${
                            m.color === col
                              ? "ring-1 ring-white scale-110"
                              : "opacity-50 hover:opacity-100"
                          }`}
                          style={{ backgroundColor: MARKER_COLOR_MAP[col].hex }}
                        />
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        onDeleteMarker(m.id);
                        if (selectedMarkerId === m.id) {
                          setSelectedMarkerId(null);
                        }
                      }}
                      aria-label="Удалить маркер"
                      className="p-1 text-zinc-500 hover:text-red-400 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Timeline toolbar */}
      <div className="h-10 shrink-0 px-4 border-b border-white/[0.06] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-semibold text-zinc-300 mr-1">
            Таймлайн
          </span>

          <button
            type="button"
            onClick={onAddClipAtPlayhead}
            title="Создать новый фрагмент от курсора (N)"
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-zinc-200 bg-[#1B1F27] hover:bg-[#232833] border border-white/[0.08] rounded transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 text-[#F97316]" />
            Фрагмент
          </button>

          <button
            type="button"
            onClick={onSplitAtPlayhead}
            disabled={!canSplitAtPlayhead}
            title={
              canSplitAtPlayhead
                ? "Разделить фрагмент по курсору (S)"
                : "Поставьте курсор внутрь фрагмента, чтобы разделить его"
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-zinc-100 bg-[#1B1F27] hover:bg-[#252B37] disabled:opacity-40 disabled:cursor-not-allowed border border-white/[0.08] rounded transition-colors cursor-pointer whitespace-nowrap"
          >
            <Scissors className="w-3.5 h-3.5 text-[#F97316]" />
            Разделить
          </button>

          {sortedMarkers.length > 0 && (
            <button
              type="button"
              onClick={onSplitByMarkers}
              title="Разрезать активный фрагмент или видео по всем маркерам"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs text-zinc-200 bg-[#1B1F27] hover:bg-[#252B37] border border-white/[0.08] rounded transition-colors cursor-pointer whitespace-nowrap"
            >
              <SplitSquareHorizontal className="w-3.5 h-3.5 text-zinc-300" />
              По маркерам
            </button>
          )}
        </div>

        {/* Markers & Zoom controls */}
        <div className="flex items-center gap-3">
          {/* Marker toolbar cluster */}
          <div className="flex items-center gap-1.5 bg-[#0D0F12] border border-white/[0.08] rounded px-2 py-0.5">
            <button
              type="button"
              onClick={handlePlaceMarker}
              title="Поставить маркер на курсоре (M)"
              className="inline-flex items-center gap-1.5 pr-1.5 text-xs font-medium text-zinc-100 hover:text-white cursor-pointer whitespace-nowrap"
            >
              <Flag
                className="w-3.5 h-3.5"
                style={{ color: MARKER_COLOR_MAP[activeColor].hex }}
              />
              Маркер
            </button>

            <div className="flex items-center gap-1 px-1.5 border-l border-white/[0.08]">
              {MARKER_COLOR_ORDER.map((col) => (
                <button
                  key={col}
                  type="button"
                  onClick={() => {
                    setActiveColor(col);
                    if (selectedMarker) {
                      onUpdateMarker(selectedMarker.id, { color: col });
                    }
                  }}
                  title={`Цвет маркера: ${MARKER_COLOR_MAP[col].label}`}
                  className={`w-2.5 h-2.5 rounded-full cursor-pointer transition-transform ${
                    activeColor === col
                      ? "ring-1 ring-white ring-offset-1 ring-offset-[#0D0F12] scale-110"
                      : "opacity-65 hover:opacity-100"
                  }`}
                  style={{ backgroundColor: MARKER_COLOR_MAP[col].hex }}
                />
              ))}
            </div>

            <div className="flex items-center gap-0.5 pl-1 border-l border-white/[0.08]">
              <button
                type="button"
                onClick={() => jumpToAdjacentMarker(-1)}
                disabled={sortedMarkers.length === 0}
                title="Предыдущий маркер ([)"
                className="p-0.5 text-zinc-400 hover:text-white disabled:opacity-30 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setShowMarkerPanel((p) => !p)}
                title="Открыть список и редактирование маркеров"
                className={`px-1.5 py-0.5 text-[11px] font-mono tabular-nums rounded transition-colors cursor-pointer whitespace-nowrap ${
                  showMarkerPanel
                    ? "bg-[#F97316] text-white"
                    : "text-zinc-300 hover:text-white hover:bg-white/[0.06]"
                }`}
              >
                {sortedMarkers.length}
              </button>
              <button
                type="button"
                onClick={() => jumpToAdjacentMarker(1)}
                disabled={sortedMarkers.length === 0}
                title="Следующий маркер (])"
                className="p-0.5 text-zinc-400 hover:text-white disabled:opacity-30 cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {selectedMarker && (
            <div className="hidden xl:flex items-center gap-1.5 text-[11px] bg-[#181C24] border border-white/[0.08] rounded px-2 py-0.5">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{
                  backgroundColor: MARKER_COLOR_MAP[selectedMarker.color].hex,
                }}
              />
              <input
                type="text"
                value={selectedMarker.label}
                onChange={(e) =>
                  onUpdateMarker(selectedMarker.id, { label: e.target.value })
                }
                aria-label="Название выбранного маркера"
                className="w-28 bg-transparent text-zinc-100 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  onDeleteMarker(selectedMarker.id);
                  setSelectedMarkerId(null);
                }}
                title="Удалить выбранный маркер"
                className="text-zinc-500 hover:text-red-400 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          )}

          {/* Timeline Zoom */}
          <div className="flex items-center gap-1.5 text-xs text-zinc-400">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
              aria-label="Уменьшить масштаб таймлайна"
              className="p-1 hover:text-white cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono tabular-nums w-8 text-center">{zoom}×</span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(4, Number((z + 0.5).toFixed(1))))}
              aria-label="Увеличить масштаб таймлайна"
              className="p-1 hover:text-white cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable track canvas */}
      <div className="flex-1 overflow-x-auto overflow-y-hidden px-4 py-2">
        <div
          ref={trackRef}
          onPointerDown={startScrub}
          className="relative h-full select-none cursor-pointer"
          style={{ width: `${zoom * 100}%`, minWidth: "100%" }}
        >
          {/* Time Ruler */}
          <div className="h-6 border-b border-white/[0.06] relative">
            {Array.from({ length: ticksCount + 1 }).map((_, idx) => {
              const pct = (idx / ticksCount) * 100;
              const sec = (idx / ticksCount) * video.duration;
              return (
                <div
                  key={idx}
                  className="absolute top-0 bottom-0 flex flex-col justify-between"
                  style={{
                    left: `${pct}%`,
                    transform:
                      idx === ticksCount
                        ? "translateX(-100%)"
                        : idx === 0
                        ? "none"
                        : "translateX(-50%)",
                  }}
                >
                  <span className="text-[10px] font-mono tabular-nums text-zinc-500">
                    {formatTimecode(sec)}
                  </span>
                  <span className="w-px h-1.5 bg-white/[0.15] mx-auto" />
                </div>
              );
            })}

            {/* Colored Event Marker Pins on Ruler */}
            {sortedMarkers.map((marker) => {
              const pct =
                video.duration > 0 ? (marker.time / video.duration) * 100 : 0;
              const hex = MARKER_COLOR_MAP[marker.color].hex;
              const isSelected = marker.id === selectedMarkerId;
              return (
                <button
                  key={marker.id}
                  type="button"
                  onPointerDown={(e) => startMarkerDrag(e, marker)}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    setSelectedMarkerId(marker.id);
                    setShowMarkerPanel(true);
                  }}
                  title={`[${formatTimecode(marker.time, true)}] ${marker.label} — клик: перейти, перетащите: сдвинуть`}
                  style={{ left: `${pct}%` }}
                  className="absolute bottom-0 -translate-x-1/2 z-30 group cursor-pointer focus:outline-none"
                >
                  <div
                    className={`w-3 h-3 rotate-45 rounded-xs border transition-transform ${
                      isSelected
                        ? "border-white scale-125"
                        : "border-[#0D0F12] group-hover:scale-115"
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                </button>
              );
            })}
          </div>

          {/* Marker vertical guide lines across tracks */}
          {sortedMarkers.map((marker) => {
            const pct =
              video.duration > 0 ? (marker.time / video.duration) * 100 : 0;
            const hex = MARKER_COLOR_MAP[marker.color].hex;
            return (
              <div
                key={`line_${marker.id}`}
                className="absolute top-6 bottom-0 w-px pointer-events-none z-10 opacity-45"
                style={{ left: `${pct}%`, backgroundColor: hex }}
              />
            );
          })}

          {/* Clips Track */}
          <div className="relative h-12 mt-2 rounded bg-[#0D0F12] border border-white/[0.05] overflow-hidden">
            {clips.map((clip, index) => {
              const leftPct = (clip.startTime / video.duration) * 100;
              const clipSpan = Math.max(0.2, clip.endTime - clip.startTime);
              const widthPct = Math.max(
                1.5,
                (clipSpan / video.duration) * 100
              );
              const isActive = clip.id === activeClipId;
              const color =
                CLIP_TRACK_COLORS[clip.colorIndex % CLIP_TRACK_COLORS.length];

              return (
                <div
                  key={clip.id}
                  onPointerDown={(e) => startClipMove(e, clip)}
                  style={{
                    left: `${leftPct}%`,
                    width: `${widthPct}%`,
                    borderColor: isActive ? "#FFFFFF" : color,
                    backgroundColor: isActive ? `${color}38` : `${color}20`,
                  }}
                  className="absolute top-1 bottom-1 rounded border flex items-center px-3 overflow-hidden group cursor-grab active:cursor-grabbing z-10"
                >
                  {/* Left trim handle */}
                  <div
                    onPointerDown={(e) => startHandleDrag(e, clip, "start")}
                    title="Потяните для обрезки начала"
                    className="absolute left-0 top-0 bottom-0 w-2.5 cursor-ew-resize bg-white/10 hover:bg-white/50 transition-colors z-20"
                  />

                  <div className="flex items-center gap-1.5 min-w-0 pointer-events-none">
                    <span className="text-[11px] font-medium text-white truncate">
                      {index + 1}. {clip.title}
                    </span>
                    {clip.captions.length > 0 && (
                      <span
                        className={`shrink-0 px-1 py-0.2 rounded text-[9px] font-mono font-semibold ${
                          clip.burnCaptions
                            ? "bg-[#FACC15]/25 text-[#FACC15]"
                            : "bg-white/10 text-zinc-400"
                        }`}
                      >
                        CC {clip.captions.length}
                      </span>
                    )}
                  </div>

                  {/* Visual Subtitle Cues along bottom edge of clip segment */}
                  {clip.captions.length > 0 && (
                    <div className="absolute left-2.5 right-2.5 bottom-0.5 h-1.5 pointer-events-auto z-20">
                      {clip.captions.map((cap) => {
                        const cLeft = Math.max(
                          0,
                          Math.min(98, (cap.startOffset / clipSpan) * 100)
                        );
                        const cWidth = Math.max(
                          3,
                          Math.min(
                            100 - cLeft,
                            ((cap.endOffset - cap.startOffset) / clipSpan) * 100
                          )
                        );
                        return (
                          <button
                            key={cap.id}
                            type="button"
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              onSelectClip(clip.id);
                              onSeek(
                                Math.min(
                                  clip.endTime - 0.05,
                                  clip.startTime + cap.startOffset + 0.05
                                )
                              );
                            }}
                            title={`Субтитр (${formatTimecode(cap.startOffset, true)}): ${cap.text}`}
                            style={{ left: `${cLeft}%`, width: `${cWidth}%` }}
                            className={`absolute top-0 bottom-0 rounded-xs transition-colors cursor-pointer ${
                              clip.burnCaptions
                                ? "bg-[#FACC15]/85 hover:bg-white"
                                : "bg-zinc-400/50 hover:bg-zinc-200"
                            }`}
                          />
                        );
                      })}
                    </div>
                  )}

                  {/* Right trim handle */}
                  <div
                    onPointerDown={(e) => startHandleDrag(e, clip, "end")}
                    title="Потяните для обрезки конца"
                    className="absolute right-0 top-0 bottom-0 w-2.5 cursor-ew-resize bg-white/10 hover:bg-white/50 transition-colors z-20"
                  />
                </div>
              );
            })}
          </div>

          {/* Full-Duration Audio Waveform Track */}
          <div
            ref={waveformBoxRef}
            onPointerMove={handleWaveformHover}
            onPointerLeave={() => setHoverWave(null)}
            onDoubleClick={(e) => {
              e.stopPropagation();
              const t = timeFromClientX(e.clientX);
              const newId = onAddMarker(activeColor, t);
              if (newId) setSelectedMarkerId(newId);
            }}
            title="Аудиоволна всего видео: оранжевые пики — активные моменты, низкие зоны — паузы. Двойной клик ставит маркер."
            className="relative h-12 mt-2 rounded bg-[#0D0F12] border border-white/[0.06] overflow-hidden"
          >
            <canvas ref={waveformCanvasRef} className="block w-full h-full" />

            <div className="pointer-events-none absolute top-1 left-2 flex items-center gap-2 text-[9px] font-mono text-zinc-400/90">
              <span>Звук 0:00 – {formatTimecode(video.duration)}</span>
              <span className="text-zinc-600" aria-hidden="true">·</span>
              <span className="text-[#F97316]">Пики</span>
              <span className="text-zinc-500">Паузы</span>
            </div>

            {hoverWave && (
              <div
                className="pointer-events-none absolute top-0 bottom-0 w-px bg-white/40 z-20"
                style={{ left: `${hoverWave.pct}%` }}
              >
                <div className="absolute top-1 left-1.5 px-1.5 py-0.5 rounded bg-[#161922]/95 border border-white/[0.12] text-[9px] font-mono tabular-nums text-white whitespace-nowrap">
                  {formatTimecode(hoverWave.time, true)} ·{" "}
                  {hoverWave.amp >= 0.6
                    ? "Пик"
                    : hoverWave.amp < 0.14
                    ? "Пауза"
                    : "Речь"}
                </div>
              </div>
            )}
          </div>

          {/* Playhead */}
          <div
            className="absolute top-0 bottom-0 w-px bg-[#F97316] pointer-events-none z-20"
            style={{ left: `${playheadPct}%` }}
          >
            <div className="w-2.5 h-3 -ml-[5px] bg-[#F97316] rounded-b-xs" />
          </div>
        </div>
      </div>
    </section>
  );
}
