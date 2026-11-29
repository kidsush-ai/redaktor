import { ArrowLeft } from "lucide-react";

interface ShortcutsViewProps {
  onBackToStudio: () => void;
}

const SHORTCUTS = [
  { key: "Пробел", action: "Воспроизведение / Пауза" },
  { key: "← / →", action: "Перемотка на 1 секунду назад или вперёд" },
  { key: "S", action: "Разделить фрагмент по текущей позиции курсора" },
  { key: "M", action: "Поставить цветной маркер события на курсоре" },
  { key: "[ / ]", action: "Перейти к предыдущему или следующему маркеру" },
  { key: "I", action: "Установить начало активного фрагмента по курсору" },
  { key: "O", action: "Установить конец активного фрагмента по курсору" },
  { key: "N", action: "Создать новый фрагмент от текущей позиции курсора" },
  { key: "L", action: "Включить или выключить повтор активного клипа" },
  { key: "E", action: "Отправить активный клип на экспорт" },
];

export function ShortcutsView({ onBackToStudio }: ShortcutsViewProps) {
  return (
    <div className="flex-1 overflow-y-auto bg-[#0D0F12] p-8">
      <div className="max-w-2xl mx-auto">
        <div className="flex items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-xl font-bold text-white tracking-tight">
              Горячие клавиши
            </h1>
            <p className="text-xs text-zinc-400 mt-1">
              Быстрое управление монтажом с клавиатуры ПК
            </p>
          </div>
          <button
            type="button"
            onClick={onBackToStudio}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-zinc-200 bg-[#171A21] hover:bg-[#202530] border border-white/[0.08] rounded-md transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            В студию
          </button>
        </div>

        <div className="rounded-lg border border-white/[0.08] bg-[#14171C] divide-y divide-white/[0.06]">
          {SHORTCUTS.map((item) => (
            <div
              key={item.key}
              className="px-5 py-3.5 flex items-center justify-between gap-4"
            >
              <span className="text-sm text-zinc-200">{item.action}</span>
              <kbd className="px-2.5 py-1 text-xs font-mono text-white bg-[#0D0F12] border border-white/[0.12] rounded">
                {item.key}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
