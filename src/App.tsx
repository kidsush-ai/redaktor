import { useCallback, useEffect, useRef, useState } from "react";
import { TopBar } from "./components/TopBar";
import { UploadDropzone } from "./components/UploadDropzone";
import { ClipsSidebar } from "./components/ClipsSidebar";
import { VideoPreviewStage } from "./components/VideoPreviewStage";
import { InspectorPanel, type InspectorTab } from "./components/InspectorPanel";
import { TimelineDock } from "./components/TimelineDock";
import { ExportQueueView } from "./components/ExportQueueView";
import { PresetsView } from "./components/PresetsView";
import { ShortcutsView } from "./components/ShortcutsView";
import { DEFAULT_FILTER_SETTINGS } from "./utils/filters";
import {
  generateClipThumbnails,
  type GeneratedThumbnail,
} from "./utils/thumbnailGenerator";
import type {
  AnalyzeMode,
  AppTab,
  AutoCutConfig,
  ClipSegment,
  ExportCompression,
  ExportFormat,
  ExportJob,
  MarkerColor,
  QualityPreset,
  StudioPreset,
  TimelineMarker,
  VideoAsset,
} from "./types";

export default function App() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [activeTab, setActiveTab] = useState<AppTab>("studio");
  const [video, setVideo] = useState<VideoAsset | null>(null);
  const [clips, setClips] = useState<ClipSegment[]>([]);
  const [markers, setMarkers] = useState<TimelineMarker[]>([]);
  const [activeClipId, setActiveClipId] = useState<string | null>(null);

  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStage, setUploadStage] = useState("Загрузка файла...");
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [analyzeNotice, setAnalyzeNotice] = useState<string | null>(null);

  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [loopClip, setLoopClip] = useState(true);
  const [seekTrigger, setSeekTrigger] = useState<{ time: number; seq: number } | null>(
    null
  );

  const [autoConfig, setAutoConfig] = useState<AutoCutConfig>({
    mode: "ai",
    targetLength: "medium",
    clipCount: 4,
    platform: "all",
  });

  const [quality, setQuality] = useState<QualityPreset>("1080p30");
  const [compression, setCompression] = useState<ExportCompression>("balanced");
  const [exportFormat, setExportFormat] = useState<ExportFormat>("mp4");
  const [normalizeAudio, setNormalizeAudio] = useState(true);
  const [activePresetId, setActivePresetId] = useState<string | null>(null);

  const [exportJobs, setExportJobs] = useState<ExportJob[]>([]);

  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("frame");
  const [focusedCueId, setFocusedCueId] = useState<string | null>(null);
  const [thumbnailsByClip, setThumbnailsByClip] = useState<
    Record<string, GeneratedThumbnail[]>
  >({});
  const [selectedThumbByClip, setSelectedThumbByClip] = useState<
    Record<string, string>
  >({});
  const [isGeneratingThumbs, setIsGeneratingThumbs] = useState(false);
  const [thumbProgressText, setThumbProgressText] = useState<string | null>(null);
  const [thumbError, setThumbError] = useState<string | null>(null);
  const thumbRunRef = useRef(0);
  const autoAttemptedThumbKeysRef = useRef<Set<string>>(new Set());

  const activeClip = clips.find((c) => c.id === activeClipId) || null;

  const requestSeek = useCallback((time: number) => {
    setCurrentTime(time);
    setSeekTrigger((prev) => ({ time, seq: (prev?.seq || 0) + 1 }));
  }, []);

  useEffect(() => {
    const hasPending = exportJobs.some(
      (j) => j.status === "queued" || j.status === "rendering"
    );
    if (!hasPending) return;

    const timer = window.setInterval(async () => {
      try {
        const res = await fetch("/api/export/jobs");
        if (res.ok) {
          const data = (await res.json()) as { jobs: ExportJob[] };
          setExportJobs(data.jobs);
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 800);

    return () => window.clearInterval(timer);
  }, [exportJobs]);

  const handleVideoLoaded = useCallback(
    (asset: VideoAsset) => {
      if (video?.localPreviewUrl) {
        URL.revokeObjectURL(video.localPreviewUrl);
      }
      const initialEnd = Math.max(
        1,
        Math.min(30, Math.round(asset.duration * 10) / 10)
      );
      const initialClip: ClipSegment = {
        id: crypto.randomUUID(),
        title: "Фрагмент 1",
        startTime: 0,
        endTime: initialEnd,
        hook: "Стартовый отрезок — нажмите «Нарезать автоматически» для поиска лучших моментов",
        selected: true,
        aspectRatio: "9:16",
        framing: "crop",
        focusX: 50,
        zoom: 1,
        transition: "cut",
        transitionDuration: 0.5,
        burnCaptions: false,
        captionPosition: "bottom",
        subtitleStyle: "classic",
        subtitleSize: "medium",
        captions: [],
        filter: { ...DEFAULT_FILTER_SETTINGS },
        colorIndex: 0,
      };
      setVideo(asset);
      setClips([initialClip]);
      setMarkers([]);
      setActiveClipId(initialClip.id);
      setAnalyzeError(null);
      setAnalyzeNotice(null);
      thumbRunRef.current += 1;
      autoAttemptedThumbKeysRef.current.clear();
      setThumbnailsByClip({});
      setSelectedThumbByClip({});
      setThumbError(null);
      setThumbProgressText(null);
      setIsGeneratingThumbs(false);
      setIsPlaying(false);
      setCurrentTime(0);
      setSeekTrigger({ time: 0, seq: 1 });
      setActiveTab("studio");
    },
    [video]
  );

  const handleFileUpload = async (file: File) => {
    setUploadError(null);
    setIsUploading(true);
    setUploadProgress(1);
    setUploadStage("Подготовка к загрузке...");

    let localPreviewUrl: string | undefined = URL.createObjectURL(file);

    try {
      const initRes = await fetch("/api/videos/upload-init", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileName: file.name,
          sizeBytes: file.size,
          mimeType: file.type || "video/mp4",
        }),
      });
      const initData = await initRes.json();
      if (!initRes.ok) {
        throw new Error(initData.error || "Не удалось начать загрузку файла.");
      }

      const uploadId: string = initData.uploadId;
      const CHUNK_SIZE = 4 * 1024 * 1024; // 4 MB chunks (safe for Cloud Run 32MB cap)
      const totalBytes = Math.max(1, file.size);
      let offset = 0;
      let chunkIndex = 0;

      while (offset < file.size) {
        const end = Math.min(file.size, offset + CHUNK_SIZE);
        const slice = file.slice(offset, end);
        const sentMb = (end / (1024 * 1024)).toFixed(1);
        const totalMb = (file.size / (1024 * 1024)).toFixed(1);
        setUploadStage(`Передача файла: ${sentMb} из ${totalMb} МБ`);

        const chunkRes = await fetch("/api/videos/upload-chunk", {
          method: "POST",
          headers: {
            "Content-Type": "application/octet-stream",
            "x-upload-id": uploadId,
            "x-chunk-index": String(chunkIndex),
          },
          body: slice,
        });

        if (!chunkRes.ok) {
          const text = await chunkRes.text();
          let msg = `Ошибка передачи фрагмента (${chunkRes.status})`;
          try {
            const parsed = JSON.parse(text);
            if (parsed.error) msg = parsed.error;
          } catch {
            // Keep HTTP status message
          }
          throw new Error(msg);
        }

        offset = end;
        chunkIndex += 1;
        setUploadProgress(Math.min(94, Math.round((offset / totalBytes) * 94)));
      }

      setUploadProgress(96);
      setUploadStage("Анализ видео и звуковой волны...");

      const completeRes = await fetch("/api/videos/upload-complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uploadId }),
      });
      const completeData = await completeRes.json();
      if (!completeRes.ok) {
        throw new Error(completeData.error || "Ошибка обработки загруженного видео.");
      }

      setUploadProgress(100);
      if (completeData.useServerStream && localPreviewUrl) {
        URL.revokeObjectURL(localPreviewUrl);
        localPreviewUrl = undefined;
      }

      handleVideoLoaded({
        ...(completeData as VideoAsset),
        localPreviewUrl,
      });
    } catch (err) {
      if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
      setUploadError(
        err instanceof Error ? err.message : "Не удалось загрузить видеофайл."
      );
    } finally {
      setIsUploading(false);
    }
  };

  const handleCreateDemo = async () => {
    setUploadError(null);
    setIsUploading(true);
    setUploadProgress(50);
    try {
      const res = await fetch("/api/videos/demo", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Не удалось создать демо-ролик.");
      }
      setUploadProgress(100);
      handleVideoLoaded(data as VideoAsset);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Ошибка создания демо.");
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeleteSourceVideo = async () => {
    if (!video) return;
    const idToDelete = video.id;
    if (video.localPreviewUrl) {
      URL.revokeObjectURL(video.localPreviewUrl);
    }
    setIsPlaying(false);
    setVideo(null);
    setClips([]);
    setMarkers([]);
    setActiveClipId(null);
    setAnalyzeError(null);
    setCurrentTime(0);
    setUploadError(null);
    thumbRunRef.current += 1;
    autoAttemptedThumbKeysRef.current.clear();
    setThumbnailsByClip({});
    setSelectedThumbByClip({});
    setThumbError(null);
    setThumbProgressText(null);
    setIsGeneratingThumbs(false);

    try {
      await fetch(`/api/videos/${idToDelete}`, { method: "DELETE" });
    } catch {
      // Ignore network cleanup error since local state is cleared
    }
  };

  const handleRunAutoCut = async (overrideMode?: AnalyzeMode) => {
    if (!video || isAnalyzing) return;
    setIsAnalyzing(true);
    setAnalyzeError(null);
    setAnalyzeNotice(null);

    const effectiveConfig = overrideMode
      ? { ...autoConfig, mode: overrideMode }
      : autoConfig;

    try {
      const res = await fetch(`/api/videos/${video.id}/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(effectiveConfig),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Не удалось выполнить автонарезку.");
      }
      if (data.notice) {
        setAnalyzeNotice(String(data.notice));
      }

      const generated: ClipSegment[] = (data.clips || []).map(
        (
          c: {
            title: string;
            startTime: number;
            endTime: number;
            hook: string;
            focusX?: number;
            captions?: Array<{
              id?: string;
              startOffset: number;
              endOffset: number;
              text: string;
            }>;
          },
          index: number
        ) => ({
          id: crypto.randomUUID(),
          title: c.title,
          startTime: c.startTime,
          endTime: c.endTime,
          hook: c.hook || "",
          selected: true,
          aspectRatio: "9:16",
          framing: "crop",
          focusX: c.focusX ?? 50,
          zoom: 1,
          transition: "cut",
          transitionDuration: 0.5,
          burnCaptions: Boolean(c.captions && c.captions.length > 0),
          captionPosition: "bottom",
          subtitleStyle: "classic",
          subtitleSize: "medium",
          captions: (c.captions || []).map((cap) => ({
            id: cap.id || crypto.randomUUID(),
            startOffset: cap.startOffset,
            endOffset: cap.endOffset,
            text: cap.text,
          })),
          filter: { ...DEFAULT_FILTER_SETTINGS },
          colorIndex: index,
        })
      );

      setClips(generated);
      if (generated.length > 0) {
        setActiveClipId(generated[0].id);
        requestSeek(generated[0].startTime);
      }
    } catch (err) {
      setAnalyzeError(err instanceof Error ? err.message : "Ошибка анализа видео.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleAddClipAt = useCallback(
    (atTime: number) => {
      if (!video) return;
      const start = Math.max(
        0,
        Math.min(video.duration - 2, Math.round(atTime * 10) / 10)
      );
      const end = Math.min(
        video.duration,
        Math.round((start + Math.min(25, Math.max(5, video.duration - start))) * 10) / 10
      );
      const newClip: ClipSegment = {
        id: crypto.randomUUID(),
        title: `Ручной фрагмент ${clips.length + 1}`,
        startTime: start,
        endTime: end,
        hook: "Добавлен вручную на таймлайне",
        selected: true,
        aspectRatio: "9:16",
        framing: "crop",
        focusX: 50,
        zoom: 1,
        transition: "cut",
        transitionDuration: 0.5,
        burnCaptions: false,
        captionPosition: "bottom",
        subtitleStyle: "classic",
        subtitleSize: "medium",
        captions: [],
        filter: { ...DEFAULT_FILTER_SETTINGS },
        colorIndex: clips.length,
      };
      setClips((prev) => [...prev, newClip]);
      setActiveClipId(newClip.id);
      requestSeek(start);
    },
    [video, clips.length, requestSeek]
  );

  const runThumbnailBatch = useCallback(
    async (targetClips: ClipSegment[]) => {
      if (!video || targetClips.length === 0) return;
      const src = video.localPreviewUrl || video.streamUrl;
      const runId = ++thumbRunRef.current;

      setIsGeneratingThumbs(true);
      setThumbError(null);

      try {
        for (let i = 0; i < targetClips.length; i++) {
          if (thumbRunRef.current !== runId) return;
          const target = targetClips[i];
          autoAttemptedThumbKeysRef.current.add(`${video.id}:${target.id}`);
          setThumbProgressText(
            `Генерация ${i + 1}/${targetClips.length}: ${target.title}`
          );
          const generated = await generateClipThumbnails(src, target);
          if (thumbRunRef.current !== runId) return;

          setThumbnailsByClip((prev) => ({ ...prev, [target.id]: generated }));
          setSelectedThumbByClip((prev) =>
            prev[target.id]
              ? prev
              : { ...prev, [target.id]: generated[0]?.id || "" }
          );
        }
      } catch (err) {
        if (thumbRunRef.current === runId) {
          setThumbError(
            err instanceof Error
              ? err.message
              : "Не удалось создать обложки из кадров видео."
          );
        }
      } finally {
        if (thumbRunRef.current === runId) {
          setIsGeneratingThumbs(false);
          setThumbProgressText(null);
        }
      }
    },
    [video]
  );

  // Automatically generate 3 Canvas thumbnail variants for every checked clip
  useEffect(() => {
    if (!video || isGeneratingThumbs || activeTab !== "studio") return;
    const missingSelected = clips.filter(
      (c) =>
        c.selected &&
        !thumbnailsByClip[c.id] &&
        !autoAttemptedThumbKeysRef.current.has(`${video.id}:${c.id}`)
    );
    if (missingSelected.length > 0) {
      runThumbnailBatch(missingSelected);
    }
  }, [
    video,
    clips,
    thumbnailsByClip,
    isGeneratingThumbs,
    activeTab,
    runThumbnailBatch,
  ]);

  const handleFocusCue = useCallback(
    (cueId: string | null, seekTime?: number) => {
      setFocusedCueId(cueId);
      if (seekTime !== undefined) {
        requestSeek(seekTime);
      }
    },
    [requestSeek]
  );

  const handleUpdateClip = useCallback(
    (clipId: string, patch: Partial<ClipSegment>) => {
      setClips((prev) =>
        prev.map((c) => (c.id === clipId ? { ...c, ...patch } : c))
      );
    },
    []
  );

  const handleDeleteClip = (clipId: string) => {
    setClips((prev) => {
      const next = prev.filter((c) => c.id !== clipId);
      if (activeClipId === clipId) {
        setActiveClipId(next[0]?.id || null);
      }
      return next;
    });
  };

  const splitSingleClipAt = useCallback(
    (
      clip: ClipSegment,
      splitAt: number,
      nextColorIndex: number
    ): [ClipSegment, ClipSegment] => {
      const cleanSplit = Math.round(splitAt * 10) / 10;
      const relSplit = Math.round((cleanSplit - clip.startTime) * 10) / 10;
      const leftCaps = clip.captions
        .filter((c) => c.startOffset < relSplit - 0.05)
        .map((c) => ({
          ...c,
          endOffset: Math.min(relSplit, c.endOffset),
        }))
        .filter((c) => c.endOffset > c.startOffset + 0.1);

      const rightCaps = clip.captions
        .filter((c) => c.endOffset > relSplit + 0.05)
        .map((c) => ({
          ...c,
          id: crypto.randomUUID(),
          startOffset: Math.max(0, Math.round((c.startOffset - relSplit) * 10) / 10),
          endOffset: Math.round((c.endOffset - relSplit) * 10) / 10,
        }))
        .filter((c) => c.endOffset > c.startOffset + 0.1);

      const baseTitle = clip.title.replace(/\s*·\s*ч\.\d+$/i, "").trim();

      const leftClip: ClipSegment = {
        ...clip,
        title: `${baseTitle} · ч.1`,
        endTime: cleanSplit,
        captions: leftCaps,
      };

      const rightClip: ClipSegment = {
        ...clip,
        id: crypto.randomUUID(),
        title: `${baseTitle} · ч.2`,
        startTime: cleanSplit,
        captions: rightCaps,
        filter: { ...clip.filter },
        colorIndex: nextColorIndex,
      };

      return [leftClip, rightClip];
    },
    []
  );

  const findSplittableClip = useCallback(
    (atTime: number): ClipSegment | null => {
      const margin = 0.5;
      if (
        activeClip &&
        atTime > activeClip.startTime + margin &&
        atTime < activeClip.endTime - margin
      ) {
        return activeClip;
      }
      return (
        clips.find(
          (c) => atTime > c.startTime + margin && atTime < c.endTime - margin
        ) || null
      );
    },
    [activeClip, clips]
  );

  const canSplitAtPlayhead = Boolean(findSplittableClip(currentTime));

  const handleSplitAtPlayhead = useCallback(() => {
    const target = findSplittableClip(currentTime);
    if (!target) return;

    const splitAt = Math.round(currentTime * 10) / 10;
    let createdRightId: string | null = null;

    setClips((prev) => {
      const idx = prev.findIndex((c) => c.id === target.id);
      if (idx === -1) return prev;
      const [left, right] = splitSingleClipAt(target, splitAt, prev.length);
      createdRightId = right.id;
      const next = [...prev];
      next.splice(idx, 1, left, right);
      return next;
    });

    if (createdRightId) {
      setActiveClipId(createdRightId);
    }
  }, [currentTime, findSplittableClip, splitSingleClipAt]);

  const handleSplitByMarkers = useCallback(() => {
    if (!video || markers.length === 0) return;
    const sortedPoints = [...markers]
      .map((m) => Math.round(m.time * 10) / 10)
      .sort((a, b) => a - b);

    setClips((prev) => {
      let nextColorIdx = prev.length;
      const splitAcrossClips = prev.flatMap((clip) => {
        const innerPoints = sortedPoints.filter(
          (t) => t > clip.startTime + 0.5 && t < clip.endTime - 0.5
        );
        if (innerPoints.length === 0) return [clip];

        const pieces: ClipSegment[] = [];
        let currentPiece = clip;
        const baseTitle = clip.title.replace(/\s*·\s*ч\.\d+$/i, "").trim();

        innerPoints.forEach((pt, idx) => {
          if (pt <= currentPiece.startTime + 0.5 || pt >= currentPiece.endTime - 0.5) {
            return;
          }
          const [left, right] = splitSingleClipAt(
            currentPiece,
            pt,
            nextColorIdx++
          );
          left.title = `${baseTitle} · ч.${idx + 1}`;
          pieces.push(left);
          currentPiece = {
            ...right,
            title: `${baseTitle} · ч.${idx + 2}`,
          };
        });

        pieces.push(currentPiece);
        return pieces;
      });

      const changed = splitAcrossClips.length > prev.length;
      if (changed) {
        return splitAcrossClips;
      }

      // If markers don't fall inside existing clips, slice full video by marker boundaries
      const boundaries = [
        0,
        ...sortedPoints.filter((t) => t > 0.5 && t < video.duration - 0.5),
        Math.round(video.duration * 10) / 10,
      ];
      const generated: ClipSegment[] = [];
      for (let i = 0; i < boundaries.length - 1; i++) {
        const s = boundaries[i];
        const e = boundaries[i + 1];
        if (e - s < 0.8) continue;
        generated.push({
          id: crypto.randomUUID(),
          title: `Эпизод ${generated.length + 1}`,
          startTime: s,
          endTime: e,
          hook: "Нарезано по маркерам на таймлайне",
          selected: true,
          aspectRatio: "9:16",
          framing: "crop",
          focusX: 50,
          zoom: 1,
          transition: "cut",
          transitionDuration: 0.5,
          burnCaptions: false,
          captionPosition: "bottom",
          subtitleStyle: "classic",
          subtitleSize: "medium",
          captions: [],
          filter: { ...DEFAULT_FILTER_SETTINGS },
          colorIndex: generated.length,
        });
      }
      return generated.length > 0 ? generated : prev;
    });
  }, [video, markers, splitSingleClipAt]);

  const handleAddMarker = useCallback(
    (color: MarkerColor = "orange", atTime?: number): string | null => {
      if (!video) return null;
      const t = Math.round((atTime !== undefined ? atTime : currentTime) * 10) / 10;
      const existing = markers.find((m) => Math.abs(m.time - t) < 0.2);
      if (existing) {
        setMarkers((prev) =>
          prev.map((m) => (m.id === existing.id ? { ...m, color } : m))
        );
        return existing.id;
      }
      const newMarker: TimelineMarker = {
        id: crypto.randomUUID(),
        time: t,
        color,
        label: `Метка ${markers.length + 1}`,
      };
      setMarkers((prev) => [...prev, newMarker]);
      return newMarker.id;
    },
    [video, currentTime, markers]
  );

  const handleUpdateMarker = useCallback(
    (markerId: string, patch: Partial<TimelineMarker>) => {
      setMarkers((prev) =>
        prev.map((m) => (m.id === markerId ? { ...m, ...patch } : m))
      );
    },
    []
  );

  const handleDeleteMarker = useCallback((markerId: string) => {
    setMarkers((prev) => prev.filter((m) => m.id !== markerId));
  }, []);

  const enqueueExport = useCallback(
    async (clip: ClipSegment, switchToQueue = true) => {
      if (!video) return;
      const res = await fetch("/api/export/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          videoId: video.id,
          clipId: clip.id,
          title: clip.title,
          startTime: clip.startTime,
          endTime: clip.endTime,
          aspectRatio: clip.aspectRatio || "9:16",
          framing: clip.framing,
          focusX: clip.focusX,
          zoom: clip.zoom,
          transition: clip.transition || "cut",
          transitionDuration: clip.transitionDuration || 0.5,
          quality,
          compression,
          format: exportFormat,
          normalizeAudio,
          burnCaptions: clip.burnCaptions,
          captionPosition: clip.captionPosition,
          subtitleStyle: clip.subtitleStyle,
          subtitleSize: clip.subtitleSize,
          captions: clip.captions,
          filter: clip.filter,
        }),
      });
      if (res.ok) {
        const job = (await res.json()) as ExportJob;
        setExportJobs((prev) => [job, ...prev]);
        if (switchToQueue) {
          setActiveTab("queue");
        }
      }
    },
    [video, quality, compression, exportFormat, normalizeAudio]
  );

  const handleExportSelected = async () => {
    const selected = clips.filter((c) => c.selected);
    for (const clip of selected) {
      await enqueueExport(clip, false);
    }
    if (selected.length > 0) {
      setActiveTab("queue");
    }
  };

  const handleApplyPreset = (preset: StudioPreset) => {
    setActivePresetId(preset.id);
    setQuality(preset.quality);
    setCompression(preset.compression);
    setExportFormat(preset.format);
    setNormalizeAudio(preset.normalizeAudio);
    setAutoConfig((prev) => ({
      ...prev,
      targetLength: preset.targetLength,
      platform: preset.platform,
    }));
    if (activeClip) {
      handleUpdateClip(activeClip.id, {
        aspectRatio: preset.aspectRatio,
        framing: preset.framing,
        burnCaptions: preset.burnCaptions,
        captionPosition: preset.captionPosition,
        subtitleStyle: preset.subtitleStyle,
        filter: { ...activeClip.filter, preset: preset.filterPreset },
      });
    }
    setActiveTab("studio");
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!video || activeTab !== "studio") return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (e.code === "Space") {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if (e.code === "ArrowLeft") {
        e.preventDefault();
        requestSeek(Math.max(0, currentTime - 1));
      } else if (e.code === "ArrowRight") {
        e.preventDefault();
        requestSeek(Math.min(video.duration, currentTime + 1));
      } else if (e.key.toLowerCase() === "l") {
        setLoopClip((prev) => !prev);
      } else if (e.key.toLowerCase() === "n") {
        handleAddClipAt(currentTime);
      } else if (e.code === "KeyS") {
        e.preventDefault();
        handleSplitAtPlayhead();
      } else if (e.code === "KeyM") {
        e.preventDefault();
        handleAddMarker("orange");
      } else if (e.code === "BracketLeft" && markers.length > 0) {
        e.preventDefault();
        const sorted = [...markers].sort((a, b) => a.time - b.time);
        const prevM = [...sorted].reverse().find((m) => m.time < currentTime - 0.15);
        requestSeek((prevM || sorted[sorted.length - 1]).time);
      } else if (e.code === "BracketRight" && markers.length > 0) {
        e.preventDefault();
        const sorted = [...markers].sort((a, b) => a.time - b.time);
        const nextM = sorted.find((m) => m.time > currentTime + 0.15);
        requestSeek((nextM || sorted[0]).time);
      } else if (e.key.toLowerCase() === "i" && activeClip) {
        const nextStart = Math.max(
          0,
          Math.min(activeClip.endTime - 1, Math.round(currentTime * 10) / 10)
        );
        handleUpdateClip(activeClip.id, { startTime: nextStart });
      } else if (e.key.toLowerCase() === "o" && activeClip) {
        const nextEnd = Math.min(
          video.duration,
          Math.max(activeClip.startTime + 1, Math.round(currentTime * 10) / 10)
        );
        handleUpdateClip(activeClip.id, { endTime: nextEnd });
      } else if (e.key.toLowerCase() === "e" && activeClip) {
        enqueueExport(activeClip, true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    video,
    activeTab,
    currentTime,
    activeClip,
    markers,
    requestSeek,
    handleAddClipAt,
    handleSplitAtPlayhead,
    handleAddMarker,
    handleUpdateClip,
    enqueueExport,
  ]);

  const activeJobsCount = exportJobs.filter(
    (j) => j.status === "queued" || j.status === "rendering"
  ).length;

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#0D0F12] text-[#F1F3F6]">
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*,.mp4,.mov,.webm,.mkv,.avi,.m4v,.flv,.wmv"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFileUpload(file);
          e.target.value = "";
        }}
      />

      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onTriggerUpload={() => {
          setActiveTab("studio");
          fileInputRef.current?.click();
        }}
        activeJobsCount={activeJobsCount}
        totalJobsCount={exportJobs.length}
        isUploading={isUploading}
      />

      {video && isUploading && (
        <div className="h-8 shrink-0 bg-[#181C24] border-b border-white/[0.08] px-6 flex items-center justify-between text-xs text-zinc-200">
          <span>{uploadStage}</span>
          <span className="font-mono tabular-nums text-[#F97316]">{uploadProgress}%</span>
        </div>
      )}

      {video && uploadError && !isUploading && (
        <div className="h-8 shrink-0 bg-red-500/15 border-b border-red-500/30 px-6 flex items-center justify-between text-xs text-red-300">
          <span>{uploadError}</span>
          <button
            type="button"
            onClick={() => setUploadError(null)}
            className="text-red-200 hover:text-white cursor-pointer"
          >
            Закрыть
          </button>
        </div>
      )}

      {activeTab === "queue" ? (
        <ExportQueueView
          jobs={exportJobs}
          onBackToStudio={() => setActiveTab("studio")}
        />
      ) : activeTab === "presets" ? (
        <PresetsView
          activePresetId={activePresetId}
          onApplyPreset={handleApplyPreset}
        />
      ) : activeTab === "shortcuts" ? (
        <ShortcutsView onBackToStudio={() => setActiveTab("studio")} />
      ) : !video ? (
        <UploadDropzone
          onFileSelected={handleFileUpload}
          onCreateDemo={handleCreateDemo}
          isUploading={isUploading}
          uploadProgress={uploadProgress}
          uploadStage={uploadStage}
          error={uploadError}
        />
      ) : (
        <main className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 flex min-h-0">
            <ClipsSidebar
              video={video}
              clips={clips}
              activeClipId={activeClipId}
              autoConfig={autoConfig}
              isAnalyzing={isAnalyzing}
              analyzeError={analyzeError}
              analyzeNotice={analyzeNotice}
              onChangeAutoConfig={setAutoConfig}
              onRunAutoCut={handleRunAutoCut}
              onDeleteSourceVideo={handleDeleteSourceVideo}
              onSelectClip={(id) => {
                setActiveClipId(id);
                const found = clips.find((c) => c.id === id);
                if (found) requestSeek(found.startTime);
              }}
              onToggleClipCheck={(id) =>
                setClips((prev) =>
                  prev.map((c) =>
                    c.id === id ? { ...c, selected: !c.selected } : c
                  )
                )
              }
              onDeleteClip={handleDeleteClip}
              onAddManualClip={() => handleAddClipAt(currentTime)}
              onToggleAllChecks={(checked) =>
                setClips((prev) => prev.map((c) => ({ ...c, selected: checked })))
              }
            />

            <VideoPreviewStage
              video={video}
              activeClip={activeClip}
              currentTime={currentTime}
              isPlaying={isPlaying}
              loopClip={loopClip}
              inspectorTab={inspectorTab}
              focusedCueId={focusedCueId}
              onTimeUpdate={setCurrentTime}
              onPlayStateChange={setIsPlaying}
              onToggleLoop={() => setLoopClip((p) => !p)}
              onSeekRequest={requestSeek}
              seekTrigger={seekTrigger}
            />

            <InspectorPanel
              videoId={video.id}
              clip={activeClip}
              allClips={clips}
              videoDuration={video.duration}
              currentTime={currentTime}
              quality={quality}
              compression={compression}
              exportFormat={exportFormat}
              normalizeAudio={normalizeAudio}
              selectedClipsCount={clips.filter((c) => c.selected).length}
              activeTab={inspectorTab}
              thumbnailsByClip={thumbnailsByClip}
              selectedThumbByClip={selectedThumbByClip}
              isGeneratingThumbs={isGeneratingThumbs}
              thumbProgressText={thumbProgressText}
              thumbError={thumbError}
              onChangeTab={setInspectorTab}
              onFocusCue={handleFocusCue}
              onSelectClip={(id) => {
                setActiveClipId(id);
                const found = clips.find((c) => c.id === id);
                if (found) requestSeek(found.startTime);
              }}
              onGenerateThumbnailsForClip={(c) => runThumbnailBatch([c])}
              onGenerateThumbnailsForSelected={() =>
                runThumbnailBatch(clips.filter((c) => c.selected))
              }
              onSelectThumbnail={(cId, tId) =>
                setSelectedThumbByClip((prev) => ({ ...prev, [cId]: tId }))
              }
              onChangeQuality={setQuality}
              onChangeCompression={setCompression}
              onChangeExportFormat={setExportFormat}
              onChangeNormalizeAudio={setNormalizeAudio}
              onUpdateClip={handleUpdateClip}
              onExportClip={(clip) => enqueueExport(clip, true)}
              onExportSelected={handleExportSelected}
            />
          </div>

          <TimelineDock
            video={video}
            clips={clips}
            markers={markers}
            activeClipId={activeClipId}
            currentTime={currentTime}
            canSplitAtPlayhead={canSplitAtPlayhead}
            onSeek={requestSeek}
            onSelectClip={setActiveClipId}
            onUpdateClipRange={(id, startTime, endTime) =>
              handleUpdateClip(id, { startTime, endTime })
            }
            onAddClipAtPlayhead={() => handleAddClipAt(currentTime)}
            onSplitAtPlayhead={handleSplitAtPlayhead}
            onSplitByMarkers={handleSplitByMarkers}
            onAddMarker={handleAddMarker}
            onUpdateMarker={handleUpdateMarker}
            onDeleteMarker={handleDeleteMarker}
          />
        </main>
      )}
    </div>
  );
}
