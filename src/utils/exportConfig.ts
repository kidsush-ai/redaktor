import type {
  ExportCompression,
  ExportFormat,
  FrameAspect,
  QualityPreset,
} from "../types";

export const QUALITY_PRESET_OPTIONS: Array<{
  id: QualityPreset;
  label: string;
  shortLabel: string;
  shortEdge: number;
  longEdge: number;
  fps: number;
  baseBitrateMbps: number;
}> = [
  {
    id: "2160p60",
    label: "4K Ultra HD · 60 fps",
    shortLabel: "4K 60fps",
    shortEdge: 2160,
    longEdge: 3840,
    fps: 60,
    baseBitrateMbps: 18,
  },
  {
    id: "2160p30",
    label: "4K Ultra HD · 30 fps",
    shortLabel: "4K 30fps",
    shortEdge: 2160,
    longEdge: 3840,
    fps: 30,
    baseBitrateMbps: 12,
  },
  {
    id: "1080p60",
    label: "Full HD 1080p · 60 fps",
    shortLabel: "1080p 60fps",
    shortEdge: 1080,
    longEdge: 1920,
    fps: 60,
    baseBitrateMbps: 8,
  },
  {
    id: "1080p30",
    label: "Full HD 1080p · 30 fps",
    shortLabel: "1080p 30fps",
    shortEdge: 1080,
    longEdge: 1920,
    fps: 30,
    baseBitrateMbps: 5,
  },
  {
    id: "720p60",
    label: "HD 720p · 60 fps",
    shortLabel: "720p 60fps",
    shortEdge: 720,
    longEdge: 1280,
    fps: 60,
    baseBitrateMbps: 4,
  },
  {
    id: "720p30",
    label: "HD 720p · 30 fps",
    shortLabel: "720p 30fps",
    shortEdge: 720,
    longEdge: 1280,
    fps: 30,
    baseBitrateMbps: 2.6,
  },
  {
    id: "480p30",
    label: "Эконом 480p · 30 fps",
    shortLabel: "480p 30fps",
    shortEdge: 480,
    longEdge: 854,
    fps: 30,
    baseBitrateMbps: 1.3,
  },
];

export const COMPRESSION_OPTIONS: Array<{
  id: ExportCompression;
  label: string;
  description: string;
  multiplier: number;
}> = [
  {
    id: "high",
    label: "Макс.",
    description: "CRF 17 · минимум потерь",
    multiplier: 1.45,
  },
  {
    id: "balanced",
    label: "Баланс",
    description: "CRF 21 · оптимально",
    multiplier: 1.0,
  },
  {
    id: "compact",
    label: "Компакт",
    description: "CRF 27 · малый вес",
    multiplier: 0.55,
  },
];

export const EXPORT_FORMAT_OPTIONS: Array<{
  id: ExportFormat;
  label: string;
  codecLabel: string;
  description: string;
  multiplier: number;
}> = [
  {
    id: "mp4",
    label: "MP4",
    codecLabel: "H.264 + AAC",
    description: "Shorts, TikTok, Reels, Telegram",
    multiplier: 1.0,
  },
  {
    id: "mov",
    label: "MOV",
    codecLabel: "QuickTime H.264",
    description: "iPhone, macOS, монтаж",
    multiplier: 1.0,
  },
  {
    id: "webm",
    label: "WebM",
    codecLabel: "VP9 + Opus",
    description: "Веб-плееры, лёгкий размер",
    multiplier: 0.78,
  },
  {
    id: "mkv",
    label: "MKV",
    codecLabel: "Matroska H.264",
    description: "Надёжный архив без потерь",
    multiplier: 1.0,
  },
];

export const FRAME_ASPECT_OPTIONS: Array<{
  id: FrameAspect;
  label: string;
  description: string;
}> = [
  { id: "9:16", label: "9:16", description: "Shorts / TikTok" },
  { id: "4:5", label: "4:5", description: "Вертикаль / Лента" },
  { id: "1:1", label: "1:1", description: "Квадрат" },
  { id: "16:9", label: "16:9", description: "Горизонталь" },
];

export function resolveExportDimensions(
  quality: QualityPreset,
  aspectRatio: FrameAspect
): { width: number; height: number; fps: number } {
  const q =
    QUALITY_PRESET_OPTIONS.find((item) => item.id === quality) ||
    QUALITY_PRESET_OPTIONS[3];

  const toEven = (n: number) => Math.max(2, Math.round(n / 2) * 2);

  if (aspectRatio === "16:9") {
    return { width: q.longEdge, height: q.shortEdge, fps: q.fps };
  }
  if (aspectRatio === "1:1") {
    return { width: q.shortEdge, height: q.shortEdge, fps: q.fps };
  }
  if (aspectRatio === "4:5") {
    return {
      width: q.shortEdge,
      height: toEven(q.shortEdge * 1.25),
      fps: q.fps,
    };
  }
  return { width: q.shortEdge, height: q.longEdge, fps: q.fps };
}

export function estimateExportBytes(
  durationSec: number,
  quality: QualityPreset,
  compression: ExportCompression,
  format: ExportFormat,
  aspectRatio: FrameAspect
): number {
  const q =
    QUALITY_PRESET_OPTIONS.find((item) => item.id === quality) ||
    QUALITY_PRESET_OPTIONS[3];
  const comp =
    COMPRESSION_OPTIONS.find((item) => item.id === compression) ||
    COMPRESSION_OPTIONS[1];
  const fmt =
    EXPORT_FORMAT_OPTIONS.find((item) => item.id === format) ||
    EXPORT_FORMAT_OPTIONS[0];

  const aspectFactor =
    aspectRatio === "1:1" ? 0.65 : aspectRatio === "4:5" ? 0.78 : 1.0;

  const mbps =
    q.baseBitrateMbps * comp.multiplier * fmt.multiplier * aspectFactor + 0.16;
  return Math.max(120 * 1024, (mbps * 1_000_000 * Math.max(1, durationSec)) / 8);
}

export function getCompressionLabel(compression: ExportCompression): string {
  return (
    COMPRESSION_OPTIONS.find((c) => c.id === compression)?.label || "Баланс"
  );
}
