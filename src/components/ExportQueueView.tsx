import {
  Download,
  AlertCircle,
  CheckCircle2,
  Loader2,
  ArrowLeft,
} from "lucide-react";
import type { ExportJob } from "../types";
import {
  getCompressionLabel,
  resolveExportDimensions,
} from "../utils/exportConfig";
import { formatBytes, formatDurationShort } from "../utils/time";

interface ExportQueueViewProps {
  jobs: ExportJob[];
  onBackToStudio: () => void;
}

export function ExportQueueView({ jobs, onBackToStudio }: ExportQueueViewProps) {
  const readyJobs = jobs.filter((j) => j.status === "done");

  const downloadAllReady = () => {
    readyJobs.forEach((job, idx) => {
      setTimeout(() => {
        const a = document.createElement("a");
        a.href = `/api/export/${job.id}/download`;
        a.download = job.fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
      }, idx * 250);
    });
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#0D0F12] p-8">
      <div className="max-w-5xl mx-auto">
        <div className="flex items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-xl font-bold text-white tracking-tight">
              Очередь экспорта
            </h1>
            <p className="text-xs text-zinc-400 mt-1">
              Готовые нарезанные клипы в выбранном качестве, сжатии и формате (MP4, MOV, WebM, MKV)
            </p>
          </div>

          <div className="flex items-center gap-3">
            {readyJobs.length > 1 && (
              <button
                type="button"
                onClick={downloadAllReady}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#F97316] hover:bg-[#EA580C] rounded-md transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Скачать все готовые ({readyJobs.length})
              </button>
            )}

            <button
              type="button"
              onClick={onBackToStudio}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-zinc-200 bg-[#171A21] hover:bg-[#202530] border border-white/[0.08] rounded-md transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Вернуться в студию
            </button>
          </div>
        </div>

        {jobs.length === 0 ? (
          <div className="rounded-lg border border-white/[0.08] bg-[#14171C] p-12 text-center">
            <p className="text-sm text-zinc-300 font-medium mb-2">
              Очередь экспорта пока пуста
            </p>
            <p className="text-xs text-zinc-500 max-w-md mx-auto mb-5">
              Выберите любой нарезанный фрагмент в студии, задайте формат и качество и нажмите кнопку экспорта.
            </p>
            <button
              type="button"
              onClick={onBackToStudio}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#F97316] hover:bg-[#EA580C] rounded-md transition-colors cursor-pointer"
            >
              Перейти в студию
            </button>
          </div>
        ) : (
          <div className="rounded-lg border border-white/[0.08] bg-[#14171C] overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.08] text-[11px] font-medium text-zinc-400">
                  <th className="py-3 px-4">Клип</th>
                  <th className="py-3 px-4">Параметры</th>
                  <th className="py-3 px-4 text-right">Длительность</th>
                  <th className="py-3 px-4">Статус</th>
                  <th className="py-3 px-4 text-right">Действие</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-xs">
                {jobs.map((job) => {
                  const fallbackDims = resolveExportDimensions(
                    job.quality,
                    job.aspectRatio || "9:16"
                  );
                  const w = job.width || fallbackDims.width;
                  const h = job.height || fallbackDims.height;
                  const fps = job.fps || fallbackDims.fps;
                  const fmtLabel = (job.format || "mp4").toUpperCase();
                  const compLabel = getCompressionLabel(
                    job.compression || "balanced"
                  );

                  return (
                    <tr
                      key={job.id}
                      className="hover:bg-white/[0.02] transition-colors"
                    >
                      <td className="py-3 px-4 font-medium text-white">
                        {job.title}
                        <div className="text-[11px] font-mono text-zinc-500 mt-0.5">
                          {job.fileName}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-zinc-300 font-mono text-[11px]">
                        <span>
                          {w}×{h} · {fps} fps
                        </span>
                        <span className="mx-1.5 text-zinc-600" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-white font-semibold">{fmtLabel}</span>
                        <span className="mx-1.5 text-zinc-600" aria-hidden="true">
                          ·
                        </span>
                        <span>{compLabel}</span>
                        {job.outputSizeBytes ? (
                          <>
                            <span className="mx-1.5 text-zinc-600" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-zinc-400 tabular-nums">
                              {formatBytes(job.outputSizeBytes)}
                            </span>
                          </>
                        ) : null}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-zinc-300">
                        {formatDurationShort(job.duration)}
                      </td>
                      <td className="py-3 px-4">
                        {job.status === "done" && (
                          <span className="inline-flex items-center gap-1.5 text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Готов к скачиванию
                          </span>
                        )}
                        {(job.status === "queued" || job.status === "rendering") && (
                          <div className="space-y-1 max-w-[180px]">
                            <div className="flex items-center gap-1.5 text-amber-400 tabular-nums">
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              Рендеринг {job.progress}%
                            </div>
                            <div className="h-1 w-full bg-[#0D0F12] rounded-full overflow-hidden">
                              <div
                                className="h-full bg-[#F97316] transition-all duration-200"
                                style={{ width: `${job.progress}%` }}
                              />
                            </div>
                          </div>
                        )}
                        {job.status === "error" && (
                          <span
                            className="inline-flex items-center gap-1.5 text-red-400"
                            title={job.error}
                          >
                            <AlertCircle className="w-3.5 h-3.5" />
                            Ошибка рендера
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {job.status === "done" ? (
                          <a
                            href={`/api/export/${job.id}/download`}
                            download={job.fileName}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#F97316] hover:bg-[#EA580C] rounded transition-colors"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Скачать {fmtLabel}
                          </a>
                        ) : (
                          <span className="text-zinc-600">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
