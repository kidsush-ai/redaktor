import type {
  CaptionCue,
  SubtitleSize,
  SubtitleStyle,
  VideoFilterId,
  VideoFilterSettings,
} from "../types";

export interface FilterPresetMeta {
  id: VideoFilterId;
  label: string;
  description: string;
  cssFilter: string;
  swatchGradient: string;
}

export const VIDEO_FILTER_PRESETS: FilterPresetMeta[] = [
  {
    id: "none",
    label: "Оригинал",
    description: "Без цветокоррекции",
    cssFilter: "",
    swatchGradient: "linear-gradient(135deg, #27272a, #52525b)",
  },
  {
    id: "cinematic",
    label: "Кино",
    description: "Тёплый контраст",
    cssFilter: "contrast(1.12) saturate(1.18) brightness(0.98) sepia(0.12)",
    swatchGradient: "linear-gradient(135deg, #78350f, #d97706)",
  },
  {
    id: "vivid",
    label: "Сочный",
    description: "Яркие цвета TikTok",
    cssFilter: "contrast(1.14) saturate(1.42) brightness(1.03)",
    swatchGradient: "linear-gradient(135deg, #db2777, #f97316)",
  },
  {
    id: "bw",
    label: "Ч/Б Нуар",
    description: "Глубокий монохром",
    cssFilter: "grayscale(1) contrast(1.24) brightness(0.98)",
    swatchGradient: "linear-gradient(135deg, #09090b, #a1a1aa)",
  },
  {
    id: "vintage",
    label: "Ретро VHS",
    description: "Мягкая плёнка",
    cssFilter: "contrast(0.94) saturate(0.82) sepia(0.28) brightness(1.03)",
    swatchGradient: "linear-gradient(135deg, #713f12, #a8a29e)",
  },
  {
    id: "cool",
    label: "Холодный",
    description: "Свежий синий тон",
    cssFilter: "contrast(1.08) saturate(1.08) hue-rotate(-8deg)",
    swatchGradient: "linear-gradient(135deg, #1e3a8a, #38bdf8)",
  },
  {
    id: "sharp",
    label: "HDR Чёткость",
    description: "Детализация и объём",
    cssFilter: "contrast(1.16) saturate(1.22) brightness(1.02)",
    swatchGradient: "linear-gradient(135deg, #0f766e, #34d399)",
  },
  {
    id: "warm_sunset",
    label: "Тёплый закат",
    description: "Янтарный мягкий свет",
    cssFilter: "contrast(1.08) saturate(1.24) sepia(0.22) brightness(1.02)",
    swatchGradient: "linear-gradient(135deg, #9a3412, #fb923c)",
  },
  {
    id: "cyberpunk",
    label: "Киберпанк",
    description: "Маджента и синий неон",
    cssFilter: "contrast(1.22) saturate(1.38) hue-rotate(14deg)",
    swatchGradient: "linear-gradient(135deg, #7e22ce, #06b6d4)",
  },
  {
    id: "matte",
    label: "Матовый лофт",
    description: "Приглушённые тени",
    cssFilter: "contrast(0.88) saturate(0.90) brightness(1.05)",
    swatchGradient: "linear-gradient(135deg, #3f3f46, #78716c)",
  },
  {
    id: "golden",
    label: "Золотой час",
    description: "Солнечный портрет",
    cssFilter: "contrast(1.06) saturate(1.20) sepia(0.16) brightness(1.04)",
    swatchGradient: "linear-gradient(135deg, #b45309, #fde047)",
  },
  {
    id: "dramatic",
    label: "Драматик",
    description: "Жёсткий глубокий тон",
    cssFilter: "contrast(1.30) saturate(0.85) brightness(0.96)",
    swatchGradient: "linear-gradient(135deg, #18181b, #52525b)",
  },
];

export const DEFAULT_FILTER_SETTINGS: VideoFilterSettings = {
  preset: "none",
  brightness: 0,
  contrast: 100,
  saturation: 100,
};

export function buildCssVideoFilter(settings: VideoFilterSettings): string {
  const presetMeta = VIDEO_FILTER_PRESETS.find((f) => f.id === settings.preset);
  const parts: string[] = [];
  if (presetMeta?.cssFilter) {
    parts.push(presetMeta.cssFilter);
  }
  if (settings.brightness !== 0) {
    parts.push(`brightness(${(1 + settings.brightness / 100).toFixed(2)})`);
  }
  if (settings.contrast !== 100) {
    parts.push(`contrast(${(settings.contrast / 100).toFixed(2)})`);
  }
  if (settings.saturation !== 100) {
    parts.push(`saturate(${(settings.saturation / 100).toFixed(2)})`);
  }
  return parts.join(" ");
}

export interface SubtitleStyleMeta {
  id: SubtitleStyle;
  label: string;
  sampleText: string;
}

export const SUBTITLE_STYLES: SubtitleStyleMeta[] = [
  { id: "classic", label: "Классика", sampleText: "Белый с тенью" },
  { id: "boxed", label: "На плашке", sampleText: "Чёрный фон" },
  { id: "highlight", label: "Жёлтый хит", sampleText: "Крупный акцент" },
  { id: "karaoke", label: "Караоке", sampleText: "По словам" },
  { id: "neon", label: "Неон", sampleText: "Стриминг" },
  { id: "gradient_pill", label: "Оранж-бейдж", sampleText: "Яркая плашка" },
  { id: "minimal_upper", label: "Кино-капс", sampleText: "РАЗРЯДКА" },
  { id: "outline_bold", label: "Жирный контур", sampleText: "Чёткая обводка" },
  { id: "red_alert", label: "Акцент-стоп", sampleText: "Красная плашка" },
];

export const SUBTITLE_SIZES: Array<{ id: SubtitleSize; label: string }> = [
  { id: "small", label: "S" },
  { id: "medium", label: "M" },
  { id: "large", label: "L" },
];

function parseSrtTimestamp(raw: string): number {
  const cleaned = raw.trim().replace(",", ".");
  const parts = cleaned.split(":").map(Number);
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  return 0;
}

export function parseSrtContent(
  content: string,
  clipStartTime: number,
  clipDuration: number
): CaptionCue[] {
  const blocks = content
    .replace(/\r\n/g, "\n")
    .trim()
    .split(/\n\s*\n/);
  const cues: CaptionCue[] = [];

  for (const block of blocks) {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    const timingLineIdx = lines.findIndex((l) => l.includes("-->"));
    if (timingLineIdx === -1) continue;

    const [startRaw, endRaw] = lines[timingLineIdx].split("-->");
    const absStart = parseSrtTimestamp(startRaw);
    const absEnd = parseSrtTimestamp(endRaw);
    const text = lines.slice(timingLineIdx + 1).join(" ").trim();
    if (!text) continue;

    // Support both absolute video SRT timestamps and clip-relative SRT timestamps
    const isRelative = absEnd <= clipDuration + 0.5 && clipStartTime > clipDuration;
    const relStart = isRelative ? absStart : absStart - clipStartTime;
    const relEnd = isRelative ? absEnd : absEnd - clipStartTime;

    if (relEnd <= 0 || relStart >= clipDuration) continue;
    const clampedStart = Math.max(0, Math.round(relStart * 10) / 10);
    const clampedEnd = Math.min(clipDuration, Math.round(relEnd * 10) / 10);
    if (clampedEnd - clampedStart < 0.3) continue;

    cues.push({
      id: crypto.randomUUID(),
      startOffset: clampedStart,
      endOffset: clampedEnd,
      text,
    });
  }

  return cues;
}
