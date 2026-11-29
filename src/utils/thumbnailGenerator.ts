import type { ClipSegment, FrameAspect } from "../types";
import { buildCssVideoFilter } from "./filters";
import { formatTimecode } from "./time";

export interface GeneratedThumbnail {
  id: string;
  clipId: string;
  variantIndex: 1 | 2 | 3;
  variantName: string;
  keyframeTime: number;
  width: number;
  height: number;
  dataUrl: string;
}

function resolveCanvasDimensions(aspect: FrameAspect): {
  width: number;
  height: number;
} {
  switch (aspect) {
    case "16:9":
      return { width: 640, height: 360 };
    case "1:1":
      return { width: 540, height: 540 };
    case "4:5":
      return { width: 540, height: 675 };
    case "9:16":
    default:
      return { width: 540, height: 960 };
  }
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        // Fill remaining words into last allowed line with ellipsis if needed
        const rest = words.slice(i + 1).join(" ");
        let last = rest ? `${current} ${rest}` : current;
        while (last.length > 3 && ctx.measureText(last).width > maxWidth) {
          last = `${last.slice(0, -4).trimEnd()}…`;
        }
        lines.push(last);
        return lines;
      }
    }
  }
  lines.push(current);
  return lines.slice(0, maxLines);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawVideoFrameToCanvas(
  ctx: CanvasRenderingContext2D,
  videoEl: HTMLVideoElement,
  clip: ClipSegment,
  cw: number,
  ch: number
) {
  const vw = Math.max(1, videoEl.videoWidth || 1280);
  const vh = Math.max(1, videoEl.videoHeight || 720);
  const cssFilter = buildCssVideoFilter(clip.filter);

  ctx.save();
  ctx.fillStyle = "#080A0D";
  ctx.fillRect(0, 0, cw, ch);

  if (clip.framing === "blur") {
    const bgScale = Math.max(cw / vw, ch / vh) * 1.15;
    const bgW = vw * bgScale;
    const bgH = vh * bgScale;
    ctx.filter = "blur(20px) brightness(0.72)";
    ctx.drawImage(videoEl, (cw - bgW) / 2, (ch - bgH) / 2, bgW, bgH);

    const fgScale = Math.min(cw / vw, ch / vh);
    const fgW = vw * fgScale;
    const fgH = vh * fgScale;
    ctx.filter = cssFilter || "none";
    ctx.drawImage(videoEl, (cw - fgW) / 2, (ch - fgH) / 2, fgW, fgH);
  } else {
    const zoom = Math.max(1, clip.zoom || 1);
    const scale = Math.max(cw / vw, ch / vh) * zoom;
    const dw = vw * scale;
    const dh = vh * scale;
    const fx = Math.max(0, Math.min(100, clip.focusX ?? 50)) / 100;
    const dx = (cw - dw) * fx;
    const dy = (ch - dh) * 0.5;
    ctx.filter = cssFilter || "none";
    ctx.drawImage(videoEl, dx, dy, dw, dh);
  }

  ctx.restore();
}

function drawVariantOverlay(
  ctx: CanvasRenderingContext2D,
  variantIndex: 1 | 2 | 3,
  hookText: string,
  clipDuration: number,
  keyframeTime: number,
  cw: number,
  ch: number
) {
  const isCompact = ch <= 420;
  const padX = Math.round(cw * 0.075);
  const maxTextWidth = cw - padX * 2;
  const title = hookText.trim() || "Ключевой момент";

  ctx.save();
  ctx.filter = "none";

  if (variantIndex === 1) {
    // Variant 1: "Кинопостер" — dramatic lower scrim + orange vertical bar + bold left-aligned hook
    const gradTop = Math.round(ch * 0.42);
    const grad = ctx.createLinearGradient(0, gradTop, 0, ch);
    grad.addColorStop(0, "rgba(10, 12, 16, 0)");
    grad.addColorStop(0.55, "rgba(10, 12, 16, 0.72)");
    grad.addColorStop(1, "rgba(10, 12, 16, 0.94)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, gradTop, cw, ch - gradTop);

    const fontSize = Math.max(22, Math.round(Math.min(cw, ch) * (isCompact ? 0.088 : 0.078)));
    ctx.font = `800 ${fontSize}px "Manrope", "Inter", system-ui, sans-serif`;
    const lineHeight = Math.round(fontSize * 1.18);
    const lines = wrapTextLines(ctx, title, maxTextWidth - 22, isCompact ? 2 : 3);
    const blockH = lines.length * lineHeight;
    const bottomOffset = Math.round(ch * 0.08);
    const startY = ch - bottomOffset - blockH;

    // Accent bar
    ctx.fillStyle = "#F97316";
    drawRoundedRect(ctx, padX, startY + 2, 6, blockH - 4, 3);
    ctx.fill();

    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.shadowColor = "rgba(0,0,0,0.85)";
    ctx.shadowBlur = 10;
    ctx.fillStyle = "#FFFFFF";
    lines.forEach((line, i) => {
      ctx.fillText(line, padX + 18, startY + i * lineHeight);
    });

    // Subtle top keyframe tag
    ctx.shadowBlur = 0;
    ctx.font = `700 ${Math.max(11, Math.round(cw * 0.025))}px "JetBrains Mono", monospace`;
    const tagText = formatTimecode(keyframeTime, false);
    const tagW = ctx.measureText(tagText).width + 18;
    ctx.fillStyle = "rgba(13, 15, 18, 0.72)";
    drawRoundedRect(ctx, padX, Math.round(ch * 0.045), tagW, 24, 4);
    ctx.fill();
    ctx.fillStyle = "#F97316";
    ctx.fillText(tagText, padX + 9, Math.round(ch * 0.045) + 5);
  } else if (variantIndex === 2) {
    // Variant 2: "Яркий CTR-бейдж" — high-contrast centered orange/amber punch headline
    const vignette = ctx.createRadialGradient(
      cw / 2,
      ch / 2,
      Math.min(cw, ch) * 0.2,
      cw / 2,
      ch / 2,
      Math.max(cw, ch) * 0.75
    );
    vignette.addColorStop(0, "rgba(0,0,0,0.06)");
    vignette.addColorStop(1, "rgba(0,0,0,0.62)");
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, cw, ch);

    const fontSize = Math.max(22, Math.round(Math.min(cw, ch) * (isCompact ? 0.085 : 0.075)));
    ctx.font = `800 ${fontSize}px "Manrope", "Inter", system-ui, sans-serif`;
    const lines = wrapTextLines(ctx, title.toUpperCase(), maxTextWidth - 28, isCompact ? 2 : 3);
    const lineHeight = Math.round(fontSize * 1.24);
    const blockH = lines.length * lineHeight;
    const centerY = Math.round(ch * (isCompact ? 0.68 : 0.66));
    const startY = centerY - blockH / 2;

    // Pill highlight behind each line for crisp CTR readability
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    lines.forEach((line, idx) => {
      const tw = ctx.measureText(line).width;
      const boxW = Math.min(maxTextWidth, tw + 28);
      const boxH = Math.round(fontSize * 1.15);
      const cy = startY + idx * lineHeight + lineHeight / 2;

      ctx.save();
      ctx.translate(cw / 2, cy);
      ctx.rotate(-0.018);
      ctx.fillStyle = idx === 0 ? "#F97316" : "#FACC15";
      drawRoundedRect(ctx, -boxW / 2, -boxH / 2, boxW, boxH, 8);
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = idx === 0 ? "#FFFFFF" : "#111318";
      ctx.fillText(line, cw / 2, cy + 1);
    });
  } else {
    // Variant 3: "Верхний заголовок" — clean top dark gradient band leaving subject unobstructed
    const bandH = Math.round(ch * (isCompact ? 0.44 : 0.36));
    const topGrad = ctx.createLinearGradient(0, 0, 0, bandH);
    topGrad.addColorStop(0, "rgba(13, 15, 18, 0.94)");
    topGrad.addColorStop(0.65, "rgba(13, 15, 18, 0.72)");
    topGrad.addColorStop(1, "rgba(13, 15, 18, 0)");
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, cw, bandH);

    const fontSize = Math.max(21, Math.round(Math.min(cw, ch) * (isCompact ? 0.082 : 0.072)));
    ctx.font = `800 ${fontSize}px "Manrope", "Inter", system-ui, sans-serif`;
    const lines = wrapTextLines(ctx, title, maxTextWidth, isCompact ? 2 : 3);
    const lineHeight = Math.round(fontSize * 1.18);
    const topPad = Math.round(ch * 0.06);

    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(4, Math.round(fontSize * 0.14));
    ctx.strokeStyle = "rgba(0, 0, 0, 0.85)";
    ctx.fillStyle = "#FFFFFF";

    lines.forEach((line, idx) => {
      const y = topPad + idx * lineHeight;
      ctx.strokeText(line, cw / 2, y);
      ctx.fillText(line, cw / 2, y);
    });

    // Thin Signal Orange rule below headline
    const ruleW = Math.min(120, Math.round(cw * 0.28));
    const ruleY = topPad + lines.length * lineHeight + 10;
    ctx.fillStyle = "#F97316";
    drawRoundedRect(ctx, (cw - ruleW) / 2, ruleY, ruleW, 4, 2);
    ctx.fill();

    // Bottom duration pill
    const durLabel = `${Math.max(1, Math.round(clipDuration))} сек`;
    ctx.font = `700 ${Math.max(11, Math.round(cw * 0.024))}px "JetBrains Mono", monospace`;
    const dw = ctx.measureText(durLabel).width + 18;
    const dx = cw - padX - dw;
    const dy = ch - Math.round(ch * 0.05) - 24;
    ctx.fillStyle = "rgba(13, 15, 18, 0.82)";
    drawRoundedRect(ctx, dx, dy, dw, 24, 5);
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#F4F4F5";
    ctx.fillText(durLabel, dx + dw / 2, dy + 12);
  }

  ctx.restore();
}

function waitForEvent(
  el: HTMLVideoElement,
  eventName: string,
  timeoutMs: number
): Promise<void> {
  return new Promise((resolve, reject) => {
    let done = false;
    const timer = window.setTimeout(() => {
      if (done) return;
      done = true;
      cleanup();
      resolve();
    }, timeoutMs);

    const onEvent = () => {
      if (done) return;
      done = true;
      cleanup();
      resolve();
    };
    const onError = () => {
      if (done) return;
      done = true;
      cleanup();
      reject(new Error("Не удалось декодировать кадр видео для обложки."));
    };
    const cleanup = () => {
      window.clearTimeout(timer);
      el.removeEventListener(eventName, onEvent);
      el.removeEventListener("error", onError);
    };

    el.addEventListener(eventName, onEvent, { once: true });
    el.addEventListener("error", onError, { once: true });
  });
}

async function seekVideoTo(el: HTMLVideoElement, targetTime: number) {
  const safeTarget = Math.max(0, targetTime);
  if (Math.abs(el.currentTime - safeTarget) < 0.04 && el.readyState >= 2) {
    return;
  }
  const waitSeek = waitForEvent(el, "seeked", 3500);
  el.currentTime = safeTarget;
  await waitSeek;
}

export async function generateClipThumbnails(
  videoSrc: string,
  clip: ClipSegment
): Promise<GeneratedThumbnail[]> {
  const videoEl = document.createElement("video");
  videoEl.muted = true;
  videoEl.playsInline = true;
  videoEl.preload = "auto";
  videoEl.crossOrigin = "anonymous";
  videoEl.src = videoSrc;

  try {
    if (videoEl.readyState < 2) {
      const waitLoaded = waitForEvent(videoEl, "loadeddata", 7000);
      videoEl.load();
      await waitLoaded;
    }

    const duration = Math.max(0.5, clip.endTime - clip.startTime);
    const maxSafeTime = Math.max(
      clip.startTime + 0.05,
      Math.min(
        clip.endTime - 0.05,
        Number.isFinite(videoEl.duration) && videoEl.duration > 0
          ? videoEl.duration - 0.05
          : clip.endTime - 0.05
      )
    );

    const clampT = (offsetRatio: number) => {
      const raw = clip.startTime + duration * offsetRatio;
      return Math.round(Math.max(clip.startTime + 0.05, Math.min(maxSafeTime, raw)) * 10) / 10;
    };

    const specs: Array<{
      variantIndex: 1 | 2 | 3;
      variantName: string;
      keyframeTime: number;
    }> = [
      { variantIndex: 1, variantName: "Кинопостер", keyframeTime: clampT(0.18) },
      { variantIndex: 2, variantName: "Яркий CTR-бейдж", keyframeTime: clampT(0.5) },
      { variantIndex: 3, variantName: "Верхний заголовок", keyframeTime: clampT(0.82) },
    ];

    const { width, height } = resolveCanvasDimensions(clip.aspectRatio || "9:16");
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Браузер не поддерживает Canvas 2D для создания обложек.");
    }

    const hookText = (clip.hook || clip.title || "Новый фрагмент").trim();
    const results: GeneratedThumbnail[] = [];

    for (const spec of specs) {
      await seekVideoTo(videoEl, spec.keyframeTime);
      drawVideoFrameToCanvas(ctx, videoEl, clip, width, height);
      drawVariantOverlay(
        ctx,
        spec.variantIndex,
        hookText,
        duration,
        spec.keyframeTime,
        width,
        height
      );

      results.push({
        id: `${clip.id}_thumb_${spec.variantIndex}`,
        clipId: clip.id,
        variantIndex: spec.variantIndex,
        variantName: spec.variantName,
        keyframeTime: spec.keyframeTime,
        width,
        height,
        dataUrl: canvas.toDataURL("image/png"),
      });
    }

    return results;
  } finally {
    videoEl.removeAttribute("src");
    videoEl.load();
  }
}

export function downloadThumbnailPng(dataUrl: string, fileName: string) {
  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
}
