export type FramingMode = "crop" | "blur";
export type ClipTransitionType = "cut" | "fade" | "wipe";
export type FrameAspect = "9:16" | "4:5" | "1:1" | "16:9";
export type QualityPreset =
  | "2160p60"
  | "2160p30"
  | "1080p60"
  | "1080p30"
  | "720p60"
  | "720p30"
  | "480p30";
export type ExportCompression = "high" | "balanced" | "compact";
export type ExportFormat = "mp4" | "mov" | "webm" | "mkv";
export type CaptionPosition = "bottom" | "center" | "top";
export type SubtitleStyle =
  | "classic"
  | "boxed"
  | "highlight"
  | "karaoke"
  | "neon"
  | "gradient_pill"
  | "minimal_upper"
  | "outline_bold"
  | "red_alert";
export type SubtitleSize = "small" | "medium" | "large";
export type VideoFilterId =
  | "none"
  | "cinematic"
  | "vivid"
  | "bw"
  | "vintage"
  | "cool"
  | "sharp"
  | "warm_sunset"
  | "cyberpunk"
  | "matte"
  | "golden"
  | "dramatic";

export type AnalyzeMode = "ai" | "acoustic";
export type TargetLength = "short" | "medium" | "long";
export type PlatformFocus = "all" | "tiktok" | "shorts";
export type AppTab = "studio" | "queue" | "presets" | "shortcuts";
export type MarkerColor = "orange" | "blue" | "green" | "yellow" | "pink" | "cyan";

export interface TimelineMarker {
  id: string;
  time: number;
  color: MarkerColor;
  label: string;
}

export interface CaptionCue {
  id: string;
  startOffset: number;
  endOffset: number;
  text: string;
}

export interface VideoFilterSettings {
  preset: VideoFilterId;
  brightness: number; // -25 to 25 (0 default)
  contrast: number; // 75 to 140 (100 default)
  saturation: number; // 0 to 160 (100 default)
}

export interface ClipSegment {
  id: string;
  title: string;
  startTime: number;
  endTime: number;
  hook: string;
  selected: boolean;
  aspectRatio: FrameAspect;
  framing: FramingMode;
  focusX: number; // 0..100
  zoom: number; // 1.0..2.2
  transition: ClipTransitionType;
  transitionDuration: number; // seconds: 0.3, 0.5, 0.8
  burnCaptions: boolean;
  captionPosition: CaptionPosition;
  subtitleStyle: SubtitleStyle;
  subtitleSize: SubtitleSize;
  captions: CaptionCue[];
  filter: VideoFilterSettings;
  colorIndex: number;
}

export interface VideoAsset {
  id: string;
  name: string;
  sizeBytes: number;
  duration: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
  waveform: number[];
  streamUrl: string;
  localPreviewUrl?: string;
}

export interface AutoCutConfig {
  mode: AnalyzeMode;
  targetLength: TargetLength;
  clipCount: number;
  platform: PlatformFocus;
}

export interface ExportJob {
  id: string;
  videoId: string;
  clipId: string;
  title: string;
  status: "queued" | "rendering" | "done" | "error";
  progress: number;
  fileName: string;
  duration: number;
  quality: QualityPreset;
  compression: ExportCompression;
  format: ExportFormat;
  aspectRatio: FrameAspect;
  framing: FramingMode;
  transition?: ClipTransitionType;
  width?: number;
  height?: number;
  fps?: number;
  outputSizeBytes?: number;
  error?: string;
  createdAt: number;
}

export interface StudioPreset {
  id: string;
  name: string;
  description: string;
  aspectRatio: FrameAspect;
  framing: FramingMode;
  quality: QualityPreset;
  compression: ExportCompression;
  format: ExportFormat;
  burnCaptions: boolean;
  captionPosition: CaptionPosition;
  subtitleStyle: SubtitleStyle;
  filterPreset: VideoFilterId;
  normalizeAudio: boolean;
  targetLength: TargetLength;
  platform: PlatformFocus;
}
