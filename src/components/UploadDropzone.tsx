import { useRef, useState, type DragEvent } from "react";
import { Film, Upload, Sparkles, Scissors } from "lucide-react";

interface UploadDropzoneProps {
  onFileSelected: (file: File) => void;
  onCreateDemo: () => void;
  isUploading: boolean;
  uploadProgress: number;
  uploadStage: string;
  error: string | null;
}

export function UploadDropzone({
  onFileSelected,
  onCreateDemo,
  isUploading,
  uploadProgress,
  uploadStage,
  error,
}: UploadDropzoneProps) {
  const [isDragging, setIsDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (isUploading) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onFileSelected(file);
    }
  };

  return (
    <div className="flex-1 flex items-center justify-center p-8 bg-[#0D0F12]">
      <div className="w-full max-w-3xl">
        <div
          onDragEnter={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDragging(true);
          }}
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDragging(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (e.currentTarget === e.target) {
              setIsDragging(false);
            }
          }}
          onDrop={handleDrop}
          className={`rounded-xl border transition-colors p-12 text-center bg-[#14171C] ${
            isDragging
              ? "border-[#F97316] bg-[#F97316]/[0.06]"
              : "border-white/[0.08] hover:border-white/[0.16]"
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            accept="video/*,.mp4,.mov,.webm,.mkv,.avi,.m4v,.flv,.wmv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onFileSelected(file);
              e.target.value = "";
            }}
          />

          <div className="mx-auto w-14 h-14 rounded-lg bg-[#1C2028] border border-white/[0.08] flex items-center justify-center mb-6">
            <Film className="w-6 h-6 text-[#F97316]" />
          </div>

          <h1 className="text-2xl font-bold text-white tracking-tight mb-3">
            Загрузите видео для автонарезки в Shorts и TikTok
          </h1>
          <p className="text-sm text-zinc-400 max-w-lg mx-auto leading-relaxed mb-8">
            Перетащите ролик любого формата (MP4, MOV, WebM, MKV, AVI) в это окно.
            Студия автоматически найдёт лучшие моменты, переведёт кадр в 9:16 и подготовит готовые MP4.
          </p>

          {isUploading ? (
            <div className="max-w-md mx-auto space-y-3">
              <div className="flex items-center justify-between text-xs text-zinc-300 tabular-nums">
                <span>{uploadStage}</span>
                <span className="font-mono">{uploadProgress}%</span>
              </div>
              <div className="h-2 w-full bg-[#0D0F12] rounded-full overflow-hidden border border-white/[0.06]">
                <div
                  className="h-full bg-[#F97316] transition-all duration-150"
                  style={{ width: `${Math.max(4, uploadProgress)}%` }}
                />
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-center gap-4 flex-wrap">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="inline-flex items-center gap-2.5 px-5 py-2.5 text-sm font-semibold text-white bg-[#F97316] hover:bg-[#EA580C] rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Upload className="w-4 h-4" />
                Выбрать файл на компьютере
              </button>

              <button
                type="button"
                onClick={onCreateDemo}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-zinc-200 bg-[#1C2028] hover:bg-[#242934] border border-white/[0.08] rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Создать тестовый ролик (36 сек)
              </button>
            </div>
          )}

          {error && (
            <div className="mt-6 text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-md px-4 py-2.5 max-w-md mx-auto">
              {error}
            </div>
          )}
        </div>

        <div className="grid grid-cols-3 gap-6 mt-6">
          <div className="p-4 rounded-lg border border-white/[0.07] bg-[#14171C]">
            <div className="flex items-center gap-2 text-sm font-semibold text-white mb-1.5">
              <Sparkles className="w-4 h-4 text-[#F97316]" />
              Автонарезка ИИ и по звуку
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Находит смысловые кульминации, смену сцен и пики громкости в любом ролике.
            </p>
          </div>
          <div className="p-4 rounded-lg border border-white/[0.07] bg-[#14171C]">
            <div className="flex items-center gap-2 text-sm font-semibold text-white mb-1.5">
              <Scissors className="w-4 h-4 text-[#F97316]" />
              5 стилей субтитров и .srt
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Караоке, плашки, жёлтый акцент, неон и авторасшифровка речи во вкладке «Субтитры».
            </p>
          </div>
          <div className="p-4 rounded-lg border border-white/[0.07] bg-[#14171C]">
            <div className="flex items-center gap-2 text-sm font-semibold text-white mb-1.5">
              <Film className="w-4 h-4 text-[#F97316]" />
              Фильтры и рендер 9:16
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              7 цветовых фильтров, ручная цветокоррекция, умный кроп и экспорт в MP4.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
