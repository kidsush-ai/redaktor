import express from "express";
import multer from "multer";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import crypto from "node:crypto";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import dotenv from "dotenv";
import { GoogleGenAI, Type } from "@google/genai";
import ffmpegStatic from "ffmpeg-static";

dotenv.config();

const execFileAsync = promisify(execFile);

const FFMPEG_BIN = fs.existsSync("/usr/bin/ffmpeg")
  ? "/usr/bin/ffmpeg"
  : ffmpegStatic || "ffmpeg";
const FFPROBE_BIN = fs.existsSync("/usr/bin/ffprobe")
  ? "/usr/bin/ffprobe"
  : "ffprobe";

const DATA_ROOT = path.join(os.tmpdir(), "kadrcut-studio");
const UPLOAD_DIR = path.join(DATA_ROOT, "uploads");
const EXPORT_DIR = path.join(DATA_ROOT, "exports");
const TEMP_DIR = path.join(DATA_ROOT, "temp");

for (const dir of [DATA_ROOT, UPLOAD_DIR, EXPORT_DIR, TEMP_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

interface VideoRecord {
  id: string;
  originalName: string;
  filePath: string;
  mimeType: string;
  sizeBytes: number;
  duration: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
  waveform: number[];
  createdAt: number;
}

interface CaptionCue {
  id: string;
  startOffset: number;
  endOffset: number;
  text: string;
}

type ServerQualityPreset =
  | "2160p60"
  | "2160p30"
  | "1080p60"
  | "1080p30"
  | "720p60"
  | "720p30"
  | "480p30";
type ServerCompression = "high" | "balanced" | "compact";
type ServerExportFormat = "mp4" | "mov" | "webm" | "mkv";
type ServerAspectRatio = "9:16" | "4:5" | "1:1" | "16:9";
type ServerTransitionType = "cut" | "fade" | "wipe";

interface ExportJobRecord {
  id: string;
  videoId: string;
  clipId: string;
  title: string;
  status: "queued" | "rendering" | "done" | "error";
  progress: number;
  outputPath: string;
  fileName: string;
  duration: number;
  quality: ServerQualityPreset;
  compression: ServerCompression;
  format: ServerExportFormat;
  aspectRatio: ServerAspectRatio;
  framing: "crop" | "blur";
  transition?: ServerTransitionType;
  width: number;
  height: number;
  fps: number;
  outputSizeBytes?: number;
  error?: string;
  createdAt: number;
}

interface UploadSession {
  id: string;
  fileName: string;
  filePath: string;
  mimeType: string;
  sizeBytes: number;
  receivedBytes: number;
  createdAt: number;
}

const videos = new Map<string, VideoRecord>();
const exportJobs = new Map<string, ExportJobRecord>();
const uploadSessions = new Map<string, UploadSession>();

function createGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function parseFrameRate(raw?: string): number {
  if (!raw) return 30;
  const parts = raw.split("/");
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    if (den > 0 && Number.isFinite(num / den)) {
      return Math.round((num / den) * 100) / 100;
    }
  }
  const val = Number(raw);
  return Number.isFinite(val) && val > 0 ? val : 30;
}

async function probeVideo(filePath: string) {
  const { stdout } = await execFileAsync(FFPROBE_BIN, [
    "-v",
    "quiet",
    "-print_format",
    "json",
    "-show_format",
    "-show_streams",
    filePath,
  ]);
  const info = JSON.parse(stdout);
  const streams: Array<Record<string, unknown>> = info.streams || [];
  const videoStream = streams.find((s) => s.codec_type === "video");
  const audioStream = streams.find((s) => s.codec_type === "audio");

  if (!videoStream) {
    throw new Error("В выбранном файле не найдена видеодорожка.");
  }

  const durationRaw =
    Number(info.format?.duration) ||
    Number(videoStream?.duration) ||
    0;

  return {
    duration: Math.max(0.5, Math.round(durationRaw * 100) / 100),
    width: Number(videoStream?.width) || 1280,
    height: Number(videoStream?.height) || 720,
    fps: parseFrameRate(String(videoStream?.avg_frame_rate || "30/1")),
    codec: String(videoStream?.codec_name || "").toLowerCase(),
    hasAudio: Boolean(audioStream),
  };
}

async function extractWaveform(
  filePath: string,
  hasAudio: boolean,
  buckets = 480
): Promise<number[]> {
  if (!hasAudio) {
    return Array.from({ length: buckets }, () => 0.08);
  }

  return new Promise((resolve) => {
    const ff = spawn(FFMPEG_BIN, [
      "-i",
      filePath,
      "-vn",
      "-ac",
      "1",
      "-ar",
      "4000",
      "-f",
      "s16le",
      "pipe:1",
    ]);

    const chunks: Buffer[] = [];
    ff.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
    ff.on("error", () =>
      resolve(Array.from({ length: buckets }, () => 0.15))
    );
    ff.on("close", () => {
      const buf = Buffer.concat(chunks);
      const sampleCount = Math.floor(buf.length / 2);
      if (sampleCount < buckets) {
        resolve(Array.from({ length: buckets }, () => 0.15));
        return;
      }

      const samplesPerBucket = Math.max(1, Math.floor(sampleCount / buckets));
      const rawEnergy: number[] = [];

      for (let i = 0; i < buckets; i++) {
        const startSample = i * samplesPerBucket;
        const endSample = Math.min(sampleCount, startSample + samplesPerBucket);
        const step = Math.max(1, Math.floor((endSample - startSample) / 100));
        let sumSq = 0;
        let peak = 0;
        let count = 0;

        for (let s = startSample; s < endSample; s += step) {
          const val = Math.abs(buf.readInt16LE(s * 2)) / 32768;
          sumSq += val * val;
          if (val > peak) peak = val;
          count += 1;
        }

        const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
        // Blend RMS (speech density) and peak (transients)
        rawEnergy.push(rms * 0.72 + peak * 0.28);
      }

      // Normalize between ambient floor (10th percentile) and active ceiling (97th percentile)
      const sorted = [...rawEnergy].sort((a, b) => a - b);
      const p10 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.1))] || 0;
      const p97 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.97))] || 0.05;
      const floor = Math.min(p10 * 0.85, p97 * 0.25);
      const span = Math.max(0.015, p97 - floor);

      const normalized = rawEnergy.map((e) => {
        const ratio = Math.max(0, Math.min(1, (e - floor) / span));
        const shaped = Math.pow(ratio, 0.95);
        return Math.max(0.03, Math.min(1, Math.round(shaped * 1000) / 1000));
      });
      resolve(normalized);
    });
  });
}

async function detectSceneChanges(
  filePath: string,
  duration: number
): Promise<number[]> {
  return new Promise((resolve) => {
    const ff = spawn(FFMPEG_BIN, [
      "-i",
      filePath,
      "-vf",
      "scale=320:-2,fps=2,select='gt(scene,0.28)',showinfo",
      "-an",
      "-f",
      "null",
      "-",
    ]);

    const timeout = setTimeout(() => {
      ff.kill("SIGKILL");
      resolve([]);
    }, 15000);

    let stderrText = "";
    ff.stderr.on("data", (d: Buffer) => {
      stderrText += d.toString();
    });
    ff.on("error", () => {
      clearTimeout(timeout);
      resolve([]);
    });
    ff.on("close", () => {
      clearTimeout(timeout);
      const timestamps: number[] = [];
      const regex = /pts_time:(\d+(?:\.\d+)?)/g;
      let match: RegExpExecArray | null;
      while ((match = regex.exec(stderrText)) !== null) {
        const t = Number(match[1]);
        if (Number.isFinite(t) && t > 1 && t < duration - 1) {
          timestamps.push(Math.round(t * 100) / 100);
        }
      }
      resolve(timestamps);
    });
  });
}

function buildAcousticClips(
  video: VideoRecord,
  options: {
    targetLength: "short" | "medium" | "long";
    requestedCount: number;
    sceneTimes: number[];
  }
) {
  const ranges: Record<"short" | "medium" | "long", [number, number]> = {
    short: [12, 26],
    medium: [25, 48],
    long: [45, 75],
  };
  const [baseMinLen, baseMaxLen] = ranges[options.targetLength];
  const minPossibleClip = 4;

  if (video.duration <= minPossibleClip + 1) {
    return [
      {
        title: "Полный фрагмент",
        startTime: 0,
        endTime: Math.round(video.duration * 10) / 10,
        hook: "Основной отрезок загруженного видео",
        captions: [
          {
            id: crypto.randomUUID(),
            startOffset: 0.3,
            endOffset: Math.max(1, Math.round((video.duration - 0.3) * 10) / 10),
            text: "Ключевой момент видео",
          },
        ],
        focusX: 50,
      },
    ];
  }

  const maxFitBy4s = Math.max(1, Math.floor(video.duration / minPossibleClip));
  const count = Math.min(options.requestedCount, maxFitBy4s);

  // Dynamically adapt window length when video is shorter than count * baseMinLen
  let minLen = baseMinLen;
  let maxLen = baseMaxLen;
  if (count * baseMinLen > video.duration) {
    const slotLen = video.duration / count;
    minLen = Math.max(minPossibleClip, Math.floor(slotLen * 0.78));
    maxLen = Math.max(minLen + 1, Math.floor(slotLen * 1.15));
  }
  const idealLen = Math.min(
    video.duration,
    Math.max(minLen, Math.round((minLen + maxLen) / 2))
  );

  const bucketSec = Math.max(0.01, video.duration / Math.max(1, video.waveform.length));

  const scoreWindow = (start: number, end: number): number => {
    const bStart = Math.max(0, Math.floor(start / bucketSec));
    const bEnd = Math.min(video.waveform.length - 1, Math.ceil(end / bucketSec));
    let energySum = 0;
    let peakCount = 0;
    for (let b = bStart; b <= bEnd; b++) {
      const v = video.waveform[b] || 0;
      energySum += v;
      if (v > 0.6) peakCount += 1;
    }
    const avgEnergy = energySum / Math.max(1, bEnd - bStart + 1);
    const hasOpeningScene = options.sceneTimes.some(
      (st) => Math.abs(st - start) <= 2.0
    )
      ? 0.25
      : 0;
    return avgEnergy * 0.7 + peakCount * 0.04 + hasOpeningScene;
  };

  // Iterative interval-splitting picker so we always find up to `count` non-overlapping clips
  const selected: Array<{ start: number; end: number; score: number }> = [];
  let freeIntervals: Array<{ from: number; to: number }> = [
    { from: 0, to: video.duration },
  ];

  while (selected.length < count && freeIntervals.length > 0) {
    let bestCandidate: {
      start: number;
      end: number;
      score: number;
      intervalIdx: number;
    } | null = null;

    for (let idx = 0; idx < freeIntervals.length; idx++) {
      const interval = freeIntervals[idx];
      const span = interval.to - interval.from;
      if (span < minPossibleClip) continue;

      const localMin = Math.min(minLen, span);
      const localIdeal = Math.min(idealLen, span);
      const step = Math.max(0.5, Math.min(2, span / 12));

      for (let s = interval.from; s <= interval.to - localMin + 0.01; s += step) {
        let e = Math.min(interval.to, s + localIdeal);
        const nearbyCut = options.sceneTimes.find(
          (st) =>
            st >= s + localMin &&
            st <= Math.min(interval.to, s + Math.min(maxLen, span))
        );
        if (nearbyCut) {
          e = nearbyCut;
        }
        const sc = scoreWindow(s, e);
        if (!bestCandidate || sc > bestCandidate.score) {
          bestCandidate = {
            start: Math.round(s * 10) / 10,
            end: Math.round(e * 10) / 10,
            score: sc,
            intervalIdx: idx,
          };
        }
      }
    }

    if (!bestCandidate) break;

    selected.push({
      start: bestCandidate.start,
      end: bestCandidate.end,
      score: bestCandidate.score,
    });

    // Split the used interval into remaining left/right gaps
    const used = freeIntervals[bestCandidate.intervalIdx];
    const nextIntervals: Array<{ from: number; to: number }> = [];
    for (let i = 0; i < freeIntervals.length; i++) {
      if (i !== bestCandidate.intervalIdx) {
        nextIntervals.push(freeIntervals[i]);
      } else {
        if (bestCandidate.start - used.from >= minPossibleClip) {
          nextIntervals.push({ from: used.from, to: bestCandidate.start });
        }
        if (used.to - bestCandidate.end >= minPossibleClip) {
          nextIntervals.push({ from: bestCandidate.end, to: used.to });
        }
      }
    }
    freeIntervals = nextIntervals;
  }

  selected.sort((a, b) => a.start - b.start);

  return selected.map((seg, idx) => ({
    title: `Фрагмент ${idx + 1} · Динамичный момент`,
    startTime: seg.start,
    endTime: seg.end,
    hook: "Выбран по пику громкости и смене кадра",
    captions: [
      {
        id: crypto.randomUUID(),
        startOffset: 0.4,
        endOffset: Math.min(4.2, Math.max(1.2, seg.end - seg.start - 0.3)),
        text: `Момент #${idx + 1}`,
      },
    ],
    focusX: 50,
  }));
}

function extractAudioAnchors(
  waveform: number[],
  duration: number
): { pauseTimes: number[]; peakTimes: number[] } {
  const n = Math.max(1, waveform.length);
  const bucketSec = duration / n;
  const pauseTimes: number[] = [];
  const peakTimes: number[] = [];

  let inPauseStart = -1;
  for (let i = 0; i < n; i++) {
    const v = waveform[i];
    const t = (i + 0.5) * bucketSec;

    if (v < 0.14) {
      if (inPauseStart < 0) inPauseStart = t;
    } else if (inPauseStart >= 0) {
      const mid = Math.round(((inPauseStart + t) / 2) * 10) / 10;
      if (t - inPauseStart >= 0.45 && mid > 0.8 && mid < duration - 0.8) {
        pauseTimes.push(mid);
      }
      inPauseStart = -1;
    }

    if (v >= 0.66) {
      const rounded = Math.round(t * 10) / 10;
      if (
        peakTimes.length === 0 ||
        rounded - peakTimes[peakTimes.length - 1] >= 2.5
      ) {
        peakTimes.push(rounded);
      }
    }
  }

  return {
    pauseTimes: pauseTimes.slice(0, 40),
    peakTimes: peakTimes.slice(0, 30),
  };
}

async function createAnalysisProxy(video: VideoRecord): Promise<string> {
  const proxyPath = path.join(TEMP_DIR, `proxy_${video.id}.mp4`);
  if (fs.existsSync(proxyPath)) return proxyPath;

  const targetFps = video.duration > 300 ? 1 : video.duration > 90 ? 2 : 3;
  const targetWidth = video.duration > 300 ? 360 : video.duration > 90 ? 420 : 480;

  const args = [
    "-y",
    "-i",
    video.filePath,
    "-vf",
    `scale='min(${targetWidth},iw)':-2,fps=${targetFps}`,
    "-c:v",
    "libx264",
    "-preset",
    "ultrafast",
    "-crf",
    "35",
  ];
  if (video.hasAudio) {
    args.push("-c:a", "aac", "-b:a", "48k", "-ac", "1");
  } else {
    args.push("-an");
  }
  args.push("-movflags", "+faststart", proxyPath);

  await execFileAsync(FFMPEG_BIN, args, { maxBuffer: 1024 * 1024 * 10 });
  return proxyPath;
}

function formatAssTimestamp(sec: number): string {
  const clamped = Math.max(0, sec);
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = Math.floor(clamped % 60);
  const cs = Math.floor((clamped - Math.floor(clamped)) * 100);
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

type ServerSubtitleStyle =
  | "classic"
  | "boxed"
  | "highlight"
  | "karaoke"
  | "neon"
  | "gradient_pill"
  | "minimal_upper"
  | "outline_bold"
  | "red_alert";
type ServerSubtitleSize = "small" | "medium" | "large";
type ServerFilterPreset =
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

interface ServerFilterSettings {
  preset: ServerFilterPreset;
  brightness: number;
  contrast: number;
  saturation: number;
}

function buildAssSubtitlesFile(
  captions: CaptionCue[],
  width: number,
  height: number,
  position: "bottom" | "center" | "top",
  style: ServerSubtitleStyle = "classic",
  size: ServerSubtitleSize = "medium"
): string {
  const assPath = path.join(TEMP_DIR, `subs_${crypto.randomUUID()}.ass`);
  const alignment = position === "top" ? 8 : position === "center" ? 5 : 2;
  const marginV = position === "center" ? 0 : Math.round(height * 0.12);
  const baseDim = Math.min(width, height);
  const scaleFactor = baseDim / 1080;
  const sizeRatio = size === "small" ? 0.04 : size === "large" ? 0.068 : 0.052;
  const fontSize = Math.max(16, Math.round(baseDim * sizeRatio));

  // ASS color format: &HAABBGGRR
  let primary = "&H00FFFFFF";
  let secondary = "&H00FFFFFF";
  let outlineColor = "&H00000000";
  let backColor = "&H96000000";
  let borderStyle = 1;
  let outline = Math.max(2, Math.round(4 * scaleFactor));
  let shadow = Math.max(1, Math.round(2 * scaleFactor));
  let spacing = 0;

  if (style === "boxed") {
    borderStyle = 3;
    outline = Math.max(4, Math.round(12 * scaleFactor));
    shadow = 0;
    outlineColor = "&H38000000";
    backColor = "&H38000000";
  } else if (style === "highlight") {
    primary = "&H0015CCFA"; // #FACC15
    outline = Math.max(2, Math.round(5 * scaleFactor));
    shadow = Math.max(1, Math.round(2 * scaleFactor));
  } else if (style === "karaoke") {
    primary = "&H001673F9"; // #F97316 highlight
    secondary = "&H00FFFFFF"; // white before spoken
    outline = Math.max(2, Math.round(5 * scaleFactor));
    shadow = Math.max(1, Math.round(2 * scaleFactor));
  } else if (style === "neon") {
    primary = "&H00FFFFFF";
    outlineColor = "&H00F2B922"; // cyan-blue border
    outline = Math.max(2, Math.round(4 * scaleFactor));
    shadow = 0;
  } else if (style === "gradient_pill") {
    borderStyle = 3;
    primary = "&H00FFFFFF";
    outlineColor = "&H001673F9"; // #F97316 Signal Orange box
    backColor = "&H001673F9";
    outline = Math.max(5, Math.round(13 * scaleFactor));
    shadow = 0;
  } else if (style === "minimal_upper") {
    primary = "&H00F6F3F1";
    outline = Math.max(1, Math.round(2 * scaleFactor));
    shadow = Math.max(1, Math.round(2 * scaleFactor));
    spacing = Math.max(2, Math.round(4 * scaleFactor));
  } else if (style === "outline_bold") {
    primary = "&H00FFFFFF";
    outlineColor = "&H00000000";
    outline = Math.max(4, Math.round(9 * scaleFactor));
    shadow = 0;
  } else if (style === "red_alert") {
    borderStyle = 3;
    primary = "&H00FFFFFF";
    outlineColor = "&H002626DC"; // #DC2626 Red banner
    backColor = "&H002626DC";
    outline = Math.max(5, Math.round(13 * scaleFactor));
    shadow = 0;
  }

  const marginH = Math.max(20, Math.round(width * 0.055));

  const header = [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    "WrapStyle: 1",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Default,Noto Sans,${fontSize},${primary},${secondary},${outlineColor},${backColor},-1,0,0,0,100,100,${spacing},0,${borderStyle},${outline},${shadow},${alignment},${marginH},${marginH},${marginV},1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];

  const lines = captions
    .filter((c) => c.text.trim().length > 0 && c.endOffset > c.startOffset)
    .map((c) => {
      const rawText = c.text.replaceAll("\\", " ").trim();
      let formattedText =
        style === "minimal_upper"
          ? rawText.toUpperCase().replaceAll("\n", "\\N")
          : rawText.replaceAll("\n", "\\N");

      if (style === "karaoke") {
        const words = rawText.split(/\s+/).filter(Boolean);
        const totalCs = Math.max(20, Math.round((c.endOffset - c.startOffset) * 100));
        const perWordCs = Math.max(10, Math.floor(totalCs / Math.max(1, words.length)));
        formattedText = words.map((w) => `{\\k${perWordCs}}${w}`).join(" ");
      }

      return `Dialogue: 0,${formatAssTimestamp(c.startOffset)},${formatAssTimestamp(c.endOffset)},Default,,0,0,0,,${formattedText}`;
    });

  fs.writeFileSync(assPath, [...header, ...lines].join("\n"), "utf8");
  return assPath;
}

function buildFfmpegColorFilters(filter?: ServerFilterSettings): string {
  if (!filter) return "";
  const chain: string[] = [];

  switch (filter.preset) {
    case "cinematic":
      chain.push(
        "eq=contrast=1.12:saturation=1.18:brightness=-0.02",
        "colorbalance=rs=0.06:gs=0.01:bs=-0.06"
      );
      break;
    case "vivid":
      chain.push("eq=contrast=1.14:saturation=1.42:brightness=0.03");
      break;
    case "bw":
      chain.push("hue=s=0", "eq=contrast=1.24:brightness=-0.02");
      break;
    case "vintage":
      chain.push(
        "eq=contrast=0.94:saturation=0.82:brightness=0.03",
        "colorbalance=rs=0.08:gs=0.04:bs=-0.08"
      );
      break;
    case "cool":
      chain.push(
        "eq=contrast=1.08:saturation=1.08",
        "colorbalance=rs=-0.06:gs=0.0:bs=0.09"
      );
      break;
    case "sharp":
      chain.push(
        "unsharp=5:5:1.1:5:5:0.0",
        "eq=contrast=1.16:saturation=1.22:brightness=0.02"
      );
      break;
    case "warm_sunset":
      chain.push(
        "eq=contrast=1.08:saturation=1.24:brightness=0.02",
        "colorbalance=rs=0.11:gs=0.03:bs=-0.10"
      );
      break;
    case "cyberpunk":
      chain.push(
        "eq=contrast=1.22:saturation=1.38",
        "colorbalance=rs=0.08:gs=-0.05:bs=0.14"
      );
      break;
    case "matte":
      chain.push("eq=contrast=0.88:saturation=0.90:brightness=0.04");
      break;
    case "golden":
      chain.push(
        "eq=contrast=1.06:saturation=1.20:brightness=0.04",
        "colorbalance=rs=0.09:gs=0.05:bs=-0.08"
      );
      break;
    case "dramatic":
      chain.push(
        "eq=contrast=1.30:saturation=0.85:brightness=-0.03",
        "unsharp=5:5:0.8:5:5:0.0"
      );
      break;
    default:
      break;
  }

  const b = Math.max(-0.25, Math.min(0.25, (Number(filter.brightness) || 0) / 100));
  const c = Math.max(0.75, Math.min(1.4, (Number(filter.contrast) || 100) / 100));
  const s = Math.max(0, Math.min(1.6, (Number(filter.saturation) || 100) / 100));

  if (Math.abs(b) > 0.005 || Math.abs(c - 1) > 0.005 || Math.abs(s - 1) > 0.005) {
    chain.push(
      `eq=brightness=${b.toFixed(3)}:contrast=${c.toFixed(3)}:saturation=${s.toFixed(3)}`
    );
  }

  return chain.length > 0 ? `,${chain.join(",")}` : "";
}

function escapeFilterPath(filePath: string): string {
  return filePath
    .replaceAll("\\", "\\\\")
    .replaceAll(":", "\\:")
    .replaceAll("'", "\\'");
}

const QUALITY_RESOLUTION_MAP: Record<
  ServerQualityPreset,
  { shortEdge: number; longEdge: number; fps: number }
> = {
  "2160p60": { shortEdge: 2160, longEdge: 3840, fps: 60 },
  "2160p30": { shortEdge: 2160, longEdge: 3840, fps: 30 },
  "1080p60": { shortEdge: 1080, longEdge: 1920, fps: 60 },
  "1080p30": { shortEdge: 1080, longEdge: 1920, fps: 30 },
  "720p60": { shortEdge: 720, longEdge: 1280, fps: 60 },
  "720p30": { shortEdge: 720, longEdge: 1280, fps: 30 },
  "480p30": { shortEdge: 480, longEdge: 854, fps: 30 },
};

const COMPRESSION_PROFILE_MAP: Record<
  ServerCompression,
  {
    x264Crf: string;
    x264Preset: string;
    aacBitrate: string;
    vp9Crf: string;
    opusBitrate: string;
  }
> = {
  high: {
    x264Crf: "17",
    x264Preset: "fast",
    aacBitrate: "256k",
    vp9Crf: "24",
    opusBitrate: "192k",
  },
  balanced: {
    x264Crf: "21",
    x264Preset: "veryfast",
    aacBitrate: "192k",
    vp9Crf: "31",
    opusBitrate: "128k",
  },
  compact: {
    x264Crf: "27",
    x264Preset: "veryfast",
    aacBitrate: "128k",
    vp9Crf: "38",
    opusBitrate: "96k",
  },
};

function resolveRenderDimensions(
  quality: ServerQualityPreset,
  aspectRatio: ServerAspectRatio
): { width: number; height: number; fps: number } {
  const q = QUALITY_RESOLUTION_MAP[quality] || QUALITY_RESOLUTION_MAP["1080p30"];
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

function runExportRender(
  job: ExportJobRecord,
  video: VideoRecord,
  params: {
    startTime: number;
    endTime: number;
    aspectRatio: ServerAspectRatio;
    framing: "crop" | "blur";
    focusX: number;
    zoom: number;
    transition: ServerTransitionType;
    transitionDuration: number;
    quality: ServerQualityPreset;
    compression: ServerCompression;
    format: ServerExportFormat;
    normalizeAudio: boolean;
    burnCaptions: boolean;
    captionPosition: "bottom" | "center" | "top";
    subtitleStyle: ServerSubtitleStyle;
    subtitleSize: ServerSubtitleSize;
    captions: CaptionCue[];
    filter?: ServerFilterSettings;
  }
) {
  job.status = "rendering";
  job.progress = 2;

  const { width: targetW, height: targetH, fps: targetFps } =
    resolveRenderDimensions(params.quality, params.aspectRatio);
  const comp =
    COMPRESSION_PROFILE_MAP[params.compression] ||
    COMPRESSION_PROFILE_MAP.balanced;
  const clipDuration = Math.max(1, params.endTime - params.startTime);

  let assFile: string | null = null;
  if (params.burnCaptions && params.captions.length > 0) {
    assFile = buildAssSubtitlesFile(
      params.captions,
      targetW,
      targetH,
      params.captionPosition,
      params.subtitleStyle,
      params.subtitleSize
    );
  }

  const focusRatio = Math.max(0, Math.min(1, params.focusX / 100));
  const zoomFactor = Math.max(1, Math.min(2.2, params.zoom));
  const colorFilter = buildFfmpegColorFilters(params.filter);
  const subFilter = assFile ? `,ass='${escapeFilterPath(assFile)}'` : "";

  const transDur = Math.max(
    0.2,
    Math.min(clipDuration / 2.2, Number(params.transitionDuration) || 0.5)
  );
  const dStr = transDur.toFixed(2);
  const outStart = Math.max(transDur, clipDuration - transDur).toFixed(2);

  let baseVideoChain = "";
  if (params.framing === "crop") {
    const scaledH = Math.max(2, Math.round((targetH * zoomFactor) / 2) * 2);
    baseVideoChain = `[0:v]scale=-2:${scaledH}:force_original_aspect_ratio=increase,scale='max(${targetW},iw)':'max(${targetH},ih)',crop=${targetW}:${targetH}:'(iw-${targetW})*${focusRatio.toFixed(3)}':'(ih-${targetH})/2'${colorFilter}${subFilter},setsar=1`;
  } else {
    baseVideoChain = `[0:v]split=2[vbg][vfg];[vbg]scale=${targetW}:${targetH}:force_original_aspect_ratio=increase,crop=${targetW}:${targetH},boxblur=24:4,eq=brightness=-0.12[bg];[vfg]scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease${colorFilter}[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2${subFilter},setsar=1`;
  }

  let filterComplex = "";
  if (params.transition === "fade") {
    filterComplex = `${baseVideoChain},fade=t=in:st=0:d=${dStr},fade=t=out:st=${outStart}:d=${dStr}[vout]`;
  } else if (params.transition === "wipe") {
    filterComplex = `${baseVideoChain}[vpre];color=c=black:s=${targetW}x${targetH}:r=${targetFps}:d=${clipDuration.toFixed(2)}[wipebg];[wipebg][vpre]overlay=x='if(lt(t,${dStr}),-W*(1-t/${dStr}),if(gt(t,${outStart}),W*((t-${outStart})/${dStr}),0))':y=0:shortest=1,setsar=1[vout]`;
  } else {
    filterComplex = `${baseVideoChain}[vout]`;
  }

  const args = [
    "-y",
    "-ss",
    params.startTime.toFixed(2),
    "-i",
    video.filePath,
    "-t",
    clipDuration.toFixed(2),
    "-filter_complex",
    filterComplex,
    "-map",
    "[vout]",
  ];

  const isWebm = params.format === "webm";

  if (video.hasAudio) {
    args.push("-map", "0:a?");
    const audioFilters: string[] = [];
    if (params.normalizeAudio) {
      audioFilters.push("loudnorm=I=-14:TP=-1.5:LRA=11");
    }
    if (params.transition === "fade") {
      audioFilters.push(
        `afade=t=in:st=0:d=${dStr}`,
        `afade=t=out:st=${outStart}:d=${dStr}`
      );
    } else if (params.transition === "wipe") {
      const quickD = Math.min(0.18, transDur).toFixed(2);
      const quickOut = Math.max(0.2, clipDuration - Number(quickD)).toFixed(2);
      audioFilters.push(
        `afade=t=in:st=0:d=${quickD}`,
        `afade=t=out:st=${quickOut}:d=${quickD}`
      );
    }
    if (audioFilters.length > 0) {
      args.push("-af", audioFilters.join(","));
    }
    if (isWebm) {
      args.push("-c:a", "libopus", "-b:a", comp.opusBitrate, "-ar", "48000");
    } else {
      args.push("-c:a", "aac", "-b:a", comp.aacBitrate, "-ar", "48000");
    }
  } else {
    args.push("-an");
  }

  args.push("-r", String(targetFps));

  if (isWebm) {
    args.push(
      "-c:v",
      "libvpx-vp9",
      "-b:v",
      "0",
      "-crf",
      comp.vp9Crf,
      "-deadline",
      "realtime",
      "-cpu-used",
      "5",
      "-row-mt",
      "1",
      "-pix_fmt",
      "yuv420p",
      "-f",
      "webm"
    );
  } else {
    args.push(
      "-c:v",
      "libx264",
      "-preset",
      comp.x264Preset,
      "-crf",
      comp.x264Crf,
      "-pix_fmt",
      "yuv420p"
    );
    if (params.format === "mov") {
      args.push("-f", "mov", "-movflags", "+faststart");
    } else if (params.format === "mkv") {
      args.push("-f", "matroska");
    } else {
      args.push("-f", "mp4", "-movflags", "+faststart");
    }
  }

  args.push("-progress", "pipe:1", job.outputPath);

  const proc = spawn(FFMPEG_BIN, args);
  let stderrLog = "";

  proc.stdout.on("data", (chunk: Buffer) => {
    const text = chunk.toString();
    const match = /out_time_ms=(\d+)/.exec(text);
    if (match) {
      const outSec = Number(match[1]) / 1_000_000;
      const pct = Math.min(98, Math.max(3, Math.round((outSec / clipDuration) * 100)));
      job.progress = pct;
    }
  });

  proc.stderr.on("data", (chunk: Buffer) => {
    stderrLog += chunk.toString();
    if (stderrLog.length > 4000) {
      stderrLog = stderrLog.slice(-4000);
    }
  });

  proc.on("error", (err) => {
    job.status = "error";
    job.error = err.message;
    if (assFile && fs.existsSync(assFile)) fs.unlinkSync(assFile);
  });

  proc.on("close", (code) => {
    if (assFile && fs.existsSync(assFile)) fs.unlinkSync(assFile);
    if (code === 0 && fs.existsSync(job.outputPath)) {
      job.status = "done";
      job.progress = 100;
      try {
        job.outputSizeBytes = fs.statSync(job.outputPath).size;
      } catch {
        // Ignore stat read errors
      }
    } else {
      job.status = "error";
      job.error = `Ошибка рендеринга (код ${code}): ${stderrLog.slice(-240)}`;
    }
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "10mb" }));

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname) || ".mp4";
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  });

  const upload = multer({
    storage,
    limits: { fileSize: 1500 * 1024 * 1024 },
  });

  async function registerUploadedVideo(
    filePath: string,
    originalName: string,
    mimeType: string,
    sizeBytes: number
  ) {
    const id = crypto.randomUUID();
    const meta = await probeVideo(filePath);
    const waveform = await extractWaveform(filePath, meta.hasAudio, 480);

    const ext = path.extname(originalName).toLowerCase();
    const browserPlayable =
      (ext === ".mp4" || ext === ".m4v" || ext === ".webm" || ext === ".mov") &&
      ["h264", "vp8", "vp9", "av1"].includes(meta.codec);

    let streamPath = filePath;
    let streamMime = mimeType || "video/mp4";

    if (!browserPlayable) {
      const previewPath = path.join(TEMP_DIR, `preview_${id}.mp4`);
      const ffArgs = [
        "-y",
        "-i",
        filePath,
        "-vf",
        "scale='min(1280,iw)':-2",
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-crf",
        "24",
        "-pix_fmt",
        "yuv420p",
      ];
      if (meta.hasAudio) {
        ffArgs.push("-c:a", "aac", "-b:a", "128k");
      } else {
        ffArgs.push("-an");
      }
      ffArgs.push("-movflags", "+faststart", previewPath);
      await execFileAsync(FFMPEG_BIN, ffArgs, { maxBuffer: 1024 * 1024 * 10 });
      streamPath = previewPath;
      streamMime = "video/mp4";
    }

    const record: VideoRecord = {
      id,
      originalName,
      filePath,
      mimeType: streamMime,
      sizeBytes,
      duration: meta.duration,
      width: meta.width,
      height: meta.height,
      fps: meta.fps,
      hasAudio: meta.hasAudio,
      waveform,
      createdAt: Date.now(),
    };

    // Keep preview path if transcoded
    if (streamPath !== filePath) {
      (record as VideoRecord & { previewPath?: string }).previewPath = streamPath;
    }

    videos.set(id, record);
    return {
      id: record.id,
      name: record.originalName,
      sizeBytes: record.sizeBytes,
      duration: record.duration,
      width: record.width,
      height: record.height,
      fps: record.fps,
      hasAudio: record.hasAudio,
      waveform: record.waveform,
      streamUrl: `/api/videos/${record.id}/stream`,
      useServerStream: !browserPlayable,
    };
  }

  app.post("/api/videos/upload-init", (req, res) => {
    const fileName = String(req.body?.fileName || "video.mp4");
    const sizeBytes = Number(req.body?.sizeBytes) || 0;
    const mimeType = String(req.body?.mimeType || "video/mp4");
    const ext = path.extname(fileName) || ".mp4";
    const uploadId = crypto.randomUUID();
    const filePath = path.join(UPLOAD_DIR, `${uploadId}${ext}`);

    fs.writeFileSync(filePath, Buffer.alloc(0));
    uploadSessions.set(uploadId, {
      id: uploadId,
      fileName,
      filePath,
      mimeType,
      sizeBytes,
      receivedBytes: 0,
      createdAt: Date.now(),
    });

    res.json({ uploadId });
  });

  app.post(
    "/api/videos/upload-chunk",
    express.raw({ type: "application/octet-stream", limit: "16mb" }),
    (req, res) => {
      const uploadId = String(req.headers["x-upload-id"] || req.query.uploadId || "");
      const session = uploadSessions.get(uploadId);
      if (!session) {
        res.status(404).json({ error: "Сессия загрузки не найдена." });
        return;
      }

      const chunk = req.body;
      if (!Buffer.isBuffer(chunk)) {
        res.status(400).json({ error: "Некорректный формат фрагмента данных." });
        return;
      }

      fs.appendFileSync(session.filePath, chunk);
      session.receivedBytes += chunk.length;
      res.json({ ok: true, receivedBytes: session.receivedBytes });
    }
  );

  app.post("/api/videos/upload-complete", async (req, res) => {
    const uploadId = String(req.body?.uploadId || "");
    const session = uploadSessions.get(uploadId);
    if (!session || !fs.existsSync(session.filePath)) {
      res.status(404).json({ error: "Файл загрузки не найден на сервере." });
      return;
    }

    try {
      const stat = fs.statSync(session.filePath);
      if (stat.size === 0) {
        res.status(400).json({ error: "Передан пустой файл." });
        return;
      }
      const payload = await registerUploadedVideo(
        session.filePath,
        session.fileName,
        session.mimeType,
        stat.size
      );
      uploadSessions.delete(uploadId);
      res.json(payload);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Не удалось прочитать видеофайл.";
      res.status(500).json({ error: message });
    }
  });

  app.post("/api/videos/upload", upload.single("video"), async (req, res) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: "Видеофайл не передан." });
        return;
      }

      const originalName = Buffer.from(req.file.originalname, "latin1").toString(
        "utf8"
      );
      const payload = await registerUploadedVideo(
        req.file.path,
        originalName,
        req.file.mimetype || "video/mp4",
        req.file.size
      );
      res.json(payload);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Не удалось обработать видео.";
      res.status(500).json({ error: message });
    }
  });

  app.post("/api/videos/demo", async (_req, res) => {
    try {
      const id = crypto.randomUUID();
      const outPath = path.join(UPLOAD_DIR, `${id}.mp4`);
      // Synthesize a 36-second 1280x720 multi-section demo clip with rhythmic audio
      await execFileAsync(FFMPEG_BIN, [
        "-y",
        "-f",
        "lavfi",
        "-i",
        "testsrc2=size=1280x720:rate=30:duration=36",
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=220:sample_rate=48000:duration=36,volume='if(lt(mod(t,9),5),0.45,0.08)':eval=frame",
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-movflags",
        "+faststart",
        outPath,
      ]);

      const stat = fs.statSync(outPath);
      const meta = await probeVideo(outPath);
      const waveform = await extractWaveform(outPath, true, 480);

      const record: VideoRecord = {
        id,
        originalName: "Демо-ролик (36 сек · 16:9).mp4",
        filePath: outPath,
        mimeType: "video/mp4",
        sizeBytes: stat.size,
        duration: meta.duration,
        width: meta.width,
        height: meta.height,
        fps: meta.fps,
        hasAudio: true,
        waveform,
        createdAt: Date.now(),
      };

      videos.set(id, record);
      res.json({
        id: record.id,
        name: record.originalName,
        sizeBytes: record.sizeBytes,
        duration: record.duration,
        width: record.width,
        height: record.height,
        fps: record.fps,
        hasAudio: record.hasAudio,
        waveform: record.waveform,
        streamUrl: `/api/videos/${record.id}/stream`,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Ошибка создания демо-видео.";
      res.status(500).json({ error: message });
    }
  });

  app.get("/api/videos/:id/stream", (req, res) => {
    const video = videos.get(req.params.id) as
      | (VideoRecord & { previewPath?: string })
      | undefined;
    const targetPath = video?.previewPath || video?.filePath;
    if (!video || !targetPath || !fs.existsSync(targetPath)) {
      res.status(404).send("Видео не найдено");
      return;
    }

    const stat = fs.statSync(targetPath);
    const total = stat.size;
    const range = req.headers.range;
    const contentType = video.mimeType.startsWith("video/")
      ? video.mimeType
      : "video/mp4";

    if (range) {
      const parts = range.replace(/bytes=/, "").split("-");
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : total - 1;
      const chunkSize = end - start + 1;
      res.writeHead(206, {
        "Content-Range": `bytes ${start}-${end}/${total}`,
        "Accept-Ranges": "bytes",
        "Content-Length": chunkSize,
        "Content-Type": contentType,
      });
      fs.createReadStream(targetPath, { start, end }).pipe(res);
    } else {
      res.writeHead(200, {
        "Content-Length": total,
        "Content-Type": contentType,
        "Accept-Ranges": "bytes",
      });
      fs.createReadStream(targetPath).pipe(res);
    }
  });

  app.delete("/api/videos/:id", (req, res) => {
    const video = videos.get(req.params.id) as
      | (VideoRecord & { previewPath?: string })
      | undefined;
    if (!video) {
      res.status(404).json({ error: "Видео не найдено." });
      return;
    }

    const proxyPath = path.join(TEMP_DIR, `proxy_${video.id}.mp4`);
    for (const file of [video.filePath, video.previewPath, proxyPath]) {
      if (file && fs.existsSync(file)) {
        try {
          fs.unlinkSync(file);
        } catch {
          // Ignore cleanup race
        }
      }
    }

    videos.delete(video.id);
    res.json({ ok: true });
  });

  async function generateWithRetry<T>(fn: () => Promise<T>): Promise<T> {
    let lastError: unknown;
    const delays = [600];
    for (let attempt = 0; attempt <= delays.length; attempt++) {
      try {
        return await fn();
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        const transient =
          msg.includes("503") ||
          msg.includes("UNAVAILABLE") ||
          msg.includes("429") ||
          msg.includes("RESOURCE_EXHAUSTED") ||
          msg.includes("DEADLINE_EXCEEDED") ||
          msg.includes("TIMEOUT");
        if (!transient || attempt === delays.length) {
          throw err;
        }
        await new Promise((r) => setTimeout(r, delays[attempt]));
      }
    }
    throw lastError;
  }

  function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("TIMEOUT: модель не ответила вовремя")),
        ms
      );
      promise.then(
        (v) => {
          clearTimeout(timer);
          resolve(v);
        },
        (e) => {
          clearTimeout(timer);
          reject(e);
        }
      );
    });
  }

  function isTransientGeminiError(err: unknown): boolean {
    const raw = err instanceof Error ? err.message : String(err);
    return (
      raw.includes("503") ||
      raw.includes("UNAVAILABLE") ||
      raw.includes("429") ||
      raw.includes("RESOURCE_EXHAUSTED") ||
      raw.includes("DEADLINE_EXCEEDED") ||
      raw.includes("TIMEOUT")
    );
  }

  function formatGeminiError(err: unknown): string {
    const raw = err instanceof Error ? err.message : String(err);
    if (raw.includes("503") || raw.includes("UNAVAILABLE")) {
      return "Модель ИИ сейчас перегружена (503). Повторите через несколько секунд или выберите режим «Сцены и звук».";
    }
    if (raw.includes("429") || raw.includes("RESOURCE_EXHAUSTED")) {
      return "Превышен лимит запросов Gemini (429). Попробуйте чуть позже или переключитесь на «Сцены и звук».";
    }
    if (raw.includes("API_KEY_INVALID") || raw.includes("403") || raw.includes("PERMISSION_DENIED")) {
      return "Проверьте ключ GEMINI_API_KEY в Settings > Secrets или используйте режим «Сцены и звук».";
    }
    return `Ошибка ИИ-анализа: ${raw}`;
  }

  function snapToNearestAnchor(
    time: number,
    anchors: number[],
    maxDelta = 1.2
  ): number {
    let best = time;
    let bestDist = maxDelta;
    for (const a of anchors) {
      const dist = Math.abs(a - time);
      if (dist <= bestDist) {
        bestDist = dist;
        best = a;
      }
    }
    return Math.round(best * 10) / 10;
  }

  app.post("/api/videos/:id/analyze", async (req, res) => {
    const video = videos.get(req.params.id);
    if (!video) {
      res.status(404).json({ error: "Видео не найдено. Загрузите файл заново." });
      return;
    }

    const mode: "ai" | "acoustic" = req.body?.mode === "acoustic" ? "acoustic" : "ai";
    const targetLength: "short" | "medium" | "long" =
      req.body?.targetLength === "short" || req.body?.targetLength === "long"
        ? req.body.targetLength
        : "medium";
    const requestedCount = Math.max(1, Math.min(10, Number(req.body?.clipCount) || 4));
    const platformFocus: string = String(req.body?.platform || "all");

    const sceneTimes = await detectSceneChanges(video.filePath, video.duration);

    if (mode === "acoustic") {
      try {
        const clips = buildAcousticClips(video, {
          targetLength,
          requestedCount,
          sceneTimes,
        });
        res.json({ mode: "acoustic", clips });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Ошибка локального анализа.";
        res.status(500).json({ error: message });
      }
      return;
    }

    const ai = createGeminiClient();
    if (!ai) {
      const clips = buildAcousticClips(video, {
        targetLength,
        requestedCount,
        sceneTimes,
      });
      res.json({
        mode: "ai-fallback",
        notice:
          "Ключ GEMINI_API_KEY не задан — фрагменты автоматически нарезаны по паузам звука и смене сцен.",
        clips,
      });
      return;
    }

    try {
      const { pauseTimes, peakTimes } = extractAudioAnchors(
        video.waveform,
        video.duration
      );
      const cutAnchors = [...pauseTimes, ...sceneTimes].sort((a, b) => a - b);

      const proxyPath = await createAnalysisProxy(video);
      const proxyBytes = fs.readFileSync(proxyPath);
      const durationGuide =
        video.duration < requestedCount * 15
          ? `примерно ${Math.max(4, Math.floor(video.duration / requestedCount))}–${Math.max(6, Math.ceil(video.duration / requestedCount) + 4)} секунд`
          : targetLength === "short"
          ? "15-28 секунд"
          : targetLength === "long"
          ? "45-75 секунд"
          : "25-50 секунд";
      const platformText =
        platformFocus === "tiktok"
          ? "TikTok (быстрый хук в первые 2 секунды, высокая динамика)"
          : platformFocus === "shorts"
          ? "YouTube Shorts (завершённая мысль, ценный вывод или яркая кульминация)"
          : "YouTube Shorts и TikTok";

      const anchorsHint = [
        pauseTimes.length > 0
          ? `Естественные паузы в речи (сек): ${pauseTimes.join(", ")}`
          : null,
        peakTimes.length > 0
          ? `Пики громкости и эмоций (сек): ${peakTimes.join(", ")}`
          : null,
        sceneTimes.length > 0
          ? `Смены сцен/кадров (сек): ${sceneTimes.slice(0, 30).join(", ")}`
          : null,
      ]
        .filter(Boolean)
        .join("\n");

      const promptText = `Проанализируй это видео (общая длительность ${video.duration.toFixed(
        1
      )} сек) и выдели ${requestedCount} лучших СТРОГО НЕПЕРЕСЕКАЮЩИХСЯ фрагментов для ${platformText}, распределённых по всему ролику.
Желаемая длина каждого клипа: ${durationGuide}.
${anchorsHint ? `\nОпорные точки монтажа (ориентируйся на них, чтобы не резать слова пополам):\n${anchorsHint}\n` : ""}
Для каждого фрагмента верни:
- startTime и endTime в секундах (в пределах 0..${video.duration.toFixed(1)}, без наложений: следующий startTime >= предыдущего endTime)
- title: цепляющий заголовок на русском языке (3–6 слов)
- hook: краткое объяснение, почему момент удерживает внимание
- focusX: горизонтальная позиция главного объекта (0..100, где 50 — центр)
- captions: 2–4 короткие субтитровые реплики с относительным временем startOffset и endOffset (от 0 до длительности этого клипа).`;

      let contentsPayload: unknown;

      if (proxyBytes.length <= 16 * 1024 * 1024) {
        contentsPayload = {
          parts: [
            {
              inlineData: {
                mimeType: "video/mp4",
                data: proxyBytes.toString("base64"),
              },
            },
            {
              text: promptText,
            },
          ],
        };
      } else {
        let uploadedFile = await ai.files.upload({
          file: proxyPath,
          config: { mimeType: "video/mp4" },
        });
        while (uploadedFile.state === "PROCESSING" && uploadedFile.name) {
          await new Promise((r) => setTimeout(r, 1500));
          uploadedFile = await ai.files.get({ name: uploadedFile.name });
        }
        contentsPayload = [uploadedFile, promptText];
      }

      const callGeminiModel = (modelName: string) =>
        generateWithRetry(() =>
          withTimeout(
            ai.models.generateContent({
              model: modelName,
              contents: contentsPayload as Parameters<typeof ai.models.generateContent>[0]["contents"],
              config: {
                systemInstruction:
                  `Ты — опытный режиссёр монтажа вертикальных роликов Shorts и TikTok. Всегда возвращай ровно ${requestedCount} (или максимум возможных для длительности ролика) непересекающихся фрагментов, равномерно покрывающих интересные моменты видео по паузам речи и сменам сцен.`,
                responseMimeType: "application/json",
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    clips: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          title: { type: Type.STRING },
                          startTime: { type: Type.NUMBER },
                          endTime: { type: Type.NUMBER },
                          hook: { type: Type.STRING },
                          focusX: { type: Type.NUMBER },
                          captions: {
                            type: Type.ARRAY,
                            items: {
                              type: Type.OBJECT,
                              properties: {
                                startOffset: { type: Type.NUMBER },
                                endOffset: { type: Type.NUMBER },
                                text: { type: Type.STRING },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            }),
            28000
          )
        );

      let response;
      try {
        response = await callGeminiModel("gemini-4-hydrogen");
      } catch (primaryErr) {
        if (!isTransientGeminiError(primaryErr)) {
          throw primaryErr;
        }
        // Fallback to fast lite model on 503/429/timeout
        response = await callGeminiModel("gemini-3.1-flash-lite");
      }

      const parsed = JSON.parse(response.text || "{}") as {
        clips?: Array<{
          title?: string;
          startTime?: number;
          endTime?: number;
          hook?: string;
          focusX?: number;
          captions?: Array<{ startOffset?: number; endOffset?: number; text?: string }>;
        }>;
      };

      const rawSorted = (parsed.clips || [])
        .map((c, idx) => {
          let start = Math.max(0, Math.min(video.duration - 2, Number(c.startTime) || 0));
          let end = Math.max(start + 2, Math.min(video.duration, Number(c.endTime) || start + 10));

          if (cutAnchors.length > 0) {
            const snappedS = snapToNearestAnchor(start, cutAnchors, 1.1);
            const snappedE = snapToNearestAnchor(end, cutAnchors, 1.1);
            if (snappedE - snappedS >= 2.5) {
              start = snappedS;
              end = snappedE;
            }
          }

          return {
            raw: c,
            idx,
            start: Math.round(start * 10) / 10,
            end: Math.round(end * 10) / 10,
          };
        })
        .filter((item) => item.end - item.start >= 2)
        .sort((a, b) => a.start - b.start);

      // Strictly remove overlaps so clips never collide on timeline
      const validClips: Array<{
        title: string;
        startTime: number;
        endTime: number;
        hook: string;
        focusX: number;
        captions: CaptionCue[];
      }> = [];

      let cursor = 0;
      for (const item of rawSorted) {
        const s = Math.max(cursor, item.start);
        const e = Math.min(video.duration, item.end);
        if (e - s < 2.2) continue;

        const dur = Math.max(2, e - s);
        const captions = (item.raw.captions || [])
          .filter((cap) => cap.text && cap.text.trim())
          .map((cap) => {
            let rawS = Number(cap.startOffset) || 0;
            let rawE = Number(cap.endOffset) || rawS + 2.5;
            if (rawS >= dur && rawS >= s - 0.5 && rawS <= e) {
              rawS -= s;
              rawE -= s;
            }
            const sOff = Math.max(0, Math.min(dur - 0.5, rawS));
            const eOff = Math.max(sOff + 0.5, Math.min(dur, rawE));
            return {
              id: crypto.randomUUID(),
              startOffset: Math.round(sOff * 10) / 10,
              endOffset: Math.round(eOff * 10) / 10,
              text: String(cap.text).trim(),
            };
          });

        validClips.push({
          title: (item.raw.title || `Фрагмент ${validClips.length + 1}`).trim(),
          startTime: Math.round(s * 10) / 10,
          endTime: Math.round(e * 10) / 10,
          hook: (item.raw.hook || "Выбрано ИИ как яркий момент").trim(),
          focusX: Math.max(0, Math.min(100, Math.round(Number(item.raw.focusX) || 50))),
          captions,
        });
        cursor = Math.round(e * 10) / 10;
      }

      if (validClips.length === 0) {
        const fallbackClips = buildAcousticClips(video, {
          targetLength,
          requestedCount,
          sceneTimes,
        });
        res.json({
          mode: "ai-fallback",
          notice:
            "ИИ вернул некорректные границы — выполнена точная нарезка по сценам и звуку.",
          clips: fallbackClips,
        });
        return;
      }

      // If AI returned fewer clips than requested, supplement with top non-overlapping acoustic/scene segments
      if (validClips.length < requestedCount && video.duration >= 10) {
        const acousticPool = buildAcousticClips(video, {
          targetLength,
          requestedCount,
          sceneTimes,
        });
        for (const cand of acousticPool) {
          if (validClips.length >= requestedCount) break;
          const overlaps = validClips.some(
            (ex) => cand.startTime < ex.endTime - 0.5 && cand.endTime > ex.startTime + 0.5
          );
          if (!overlaps) {
            validClips.push(cand);
          }
        }
        validClips.sort((a, b) => a.startTime - b.startTime);
      }

      res.json({ mode: "ai", clips: validClips });
    } catch (err) {
      if (isTransientGeminiError(err)) {
        const fallbackClips = buildAcousticClips(video, {
          targetLength,
          requestedCount,
          sceneTimes,
        });
        res.json({
          mode: "ai-fallback",
          notice:
            "Сервер ИИ сейчас перегружен (503) — фрагменты нарезаны локально по пикам звука и смене сцен.",
          clips: fallbackClips,
        });
        return;
      }
      res.status(500).json({ error: formatGeminiError(err) });
    }
  });

  app.post("/api/videos/:id/transcribe-clip", async (req, res) => {
    const video = videos.get(req.params.id);
    if (!video) {
      res.status(404).json({ error: "Видео не найдено." });
      return;
    }

    const ai = createGeminiClient();
    if (!ai) {
      res.status(400).json({
        error:
          "Ключ GEMINI_API_KEY не настроен на сервере. Добавьте его в Settings > Secrets или загрузите .srt файл.",
      });
      return;
    }

    const startTime = Math.max(0, Math.min(video.duration - 1, Number(req.body?.startTime) || 0));
    const endTime = Math.max(startTime + 1, Math.min(video.duration, Number(req.body?.endTime) || video.duration));
    const clipDur = Math.max(1, endTime - startTime);
    const snippetPath = path.join(TEMP_DIR, `snippet_${crypto.randomUUID()}.mp4`);

    try {
      const ffArgs = [
        "-y",
        "-ss",
        startTime.toFixed(2),
        "-i",
        video.filePath,
        "-t",
        clipDur.toFixed(2),
        "-vf",
        "scale='min(480,iw)':-2,fps=3",
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-crf",
        "34",
      ];
      if (video.hasAudio) {
        ffArgs.push("-c:a", "aac", "-b:a", "64k", "-ac", "1");
      } else {
        ffArgs.push("-an");
      }
      ffArgs.push(snippetPath);

      await execFileAsync(FFMPEG_BIN, ffArgs, { maxBuffer: 1024 * 1024 * 10 });
      const bytes = fs.readFileSync(snippetPath);

      const callTranscribe = (modelName: string) =>
        generateWithRetry(() =>
          ai.models.generateContent({
            model: modelName,
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType: "video/mp4",
                    data: bytes.toString("base64"),
                  },
                },
                {
                  text: `Расшифруй речь или ключевые события этого ${clipDur.toFixed(
                    1
                  )}-секундного фрагмента в виде коротких динамичных субтитров для Shorts/TikTok (по 2–5 слов в строке). Укажи startOffset и endOffset в секундах от 0 до ${clipDur.toFixed(
                    1
                  )}.`,
                },
              ],
            },
            config: {
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  captions: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        startOffset: { type: Type.NUMBER },
                        endOffset: { type: Type.NUMBER },
                        text: { type: Type.STRING },
                      },
                    },
                  },
                },
              },
            },
          })
        );

      let response;
      try {
        response = await callTranscribe("gemini-4-hydrogen");
      } catch (primaryErr) {
        if (!isTransientGeminiError(primaryErr)) throw primaryErr;
        response = await callTranscribe("gemini-3.1-flash-lite");
      }

      const parsed = JSON.parse(response.text || "{}") as {
        captions?: Array<{ startOffset?: number; endOffset?: number; text?: string }>;
      };

      const captions = (parsed.captions || [])
        .filter((c) => c.text && c.text.trim())
        .map((c) => {
          const s = Math.max(0, Math.min(clipDur - 0.4, Number(c.startOffset) || 0));
          const e = Math.max(s + 0.4, Math.min(clipDur, Number(c.endOffset) || s + 2));
          return {
            id: crypto.randomUUID(),
            startOffset: Math.round(s * 10) / 10,
            endOffset: Math.round(e * 10) / 10,
            text: String(c.text).trim(),
          };
        });

      res.json({ captions });
    } catch (err) {
      res.status(500).json({ error: formatGeminiError(err) });
    } finally {
      if (fs.existsSync(snippetPath)) {
        fs.unlinkSync(snippetPath);
      }
    }
  });

  app.post("/api/export/start", (req, res) => {
    const {
      videoId,
      clipId,
      title,
      startTime,
      endTime,
      aspectRatio = "9:16",
      framing = "crop",
      focusX = 50,
      zoom = 1,
      transition = "cut",
      transitionDuration = 0.5,
      quality = "1080p30",
      compression = "balanced",
      format = "mp4",
      normalizeAudio = true,
      burnCaptions = false,
      captionPosition = "bottom",
      subtitleStyle = "classic",
      subtitleSize = "medium",
      captions = [],
      filter,
    } = req.body || {};

    const video = videos.get(String(videoId));
    if (!video) {
      res.status(404).json({ error: "Исходное видео не найдено." });
      return;
    }

    const safeQuality: ServerQualityPreset =
      quality in QUALITY_RESOLUTION_MAP
        ? (quality as ServerQualityPreset)
        : "1080p30";
    const safeCompression: ServerCompression =
      compression in COMPRESSION_PROFILE_MAP
        ? (compression as ServerCompression)
        : "balanced";
    const safeFormat: ServerExportFormat =
      format === "mov" || format === "webm" || format === "mkv"
        ? format
        : "mp4";
    const safeAspect: ServerAspectRatio =
      aspectRatio === "4:5" || aspectRatio === "1:1" || aspectRatio === "16:9"
        ? aspectRatio
        : "9:16";
    const safeTransition: ServerTransitionType =
      transition === "fade" || transition === "wipe" ? transition : "cut";
    const safeTransDur = Math.max(
      0.2,
      Math.min(1.5, Number(transitionDuration) || 0.5)
    );

    const dims = resolveRenderDimensions(safeQuality, safeAspect);
    const safeStart = Math.max(0, Math.min(video.duration - 1, Number(startTime) || 0));
    const safeEnd = Math.max(safeStart + 1, Math.min(video.duration, Number(endTime) || video.duration));

    const jobId = crypto.randomUUID();
    const safeBase =
      String(title || "clip")
        .replace(/[^\p{L}\p{N}_-]+/gu, "_")
        .slice(0, 48) || "short";
    const fileName = `${safeBase}_${safeQuality}_${jobId.slice(0, 6)}.${safeFormat}`;
    const outputPath = path.join(EXPORT_DIR, fileName);

    const job: ExportJobRecord = {
      id: jobId,
      videoId: video.id,
      clipId: String(clipId || jobId),
      title: String(title || "Клип"),
      status: "queued",
      progress: 0,
      outputPath,
      fileName,
      duration: Math.round((safeEnd - safeStart) * 10) / 10,
      quality: safeQuality,
      compression: safeCompression,
      format: safeFormat,
      aspectRatio: safeAspect,
      framing: framing === "blur" ? "blur" : "crop",
      transition: safeTransition,
      width: dims.width,
      height: dims.height,
      fps: dims.fps,
      createdAt: Date.now(),
    };

    exportJobs.set(jobId, job);

    runExportRender(job, video, {
      startTime: safeStart,
      endTime: safeEnd,
      aspectRatio: safeAspect,
      framing: job.framing,
      focusX: Number(focusX) || 50,
      zoom: Number(zoom) || 1,
      transition: safeTransition,
      transitionDuration: safeTransDur,
      quality: safeQuality,
      compression: safeCompression,
      format: safeFormat,
      normalizeAudio: Boolean(normalizeAudio),
      burnCaptions: Boolean(burnCaptions),
      captionPosition,
      subtitleStyle,
      subtitleSize,
      captions: Array.isArray(captions) ? captions : [],
      filter,
    });

    res.json(job);
  });

  app.get("/api/export/jobs", (_req, res) => {
    const list = Array.from(exportJobs.values()).sort(
      (a, b) => b.createdAt - a.createdAt
    );
    res.json({ jobs: list });
  });

  app.get("/api/export/:jobId/download", (req, res) => {
    const job = exportJobs.get(req.params.jobId);
    if (!job || job.status !== "done" || !fs.existsSync(job.outputPath)) {
      res.status(404).send("Готовый файл не найден");
      return;
    }
    res.download(job.outputPath, job.fileName);
  });

  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(3000, "0.0.0.0", () => {
    console.log("КадрCut server listening on http://0.0.0.0:3000");
  });
}

startServer();
