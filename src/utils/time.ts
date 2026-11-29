export function formatTimecode(seconds: number, withTenths = false): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe - Math.floor(safe)) * 10);

  const base = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  return withTenths ? `${base}.${tenths}` : base;
}

export function formatDurationShort(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds * 10) / 10);
  if (safe < 60) {
    return `${safe.toFixed(safe % 1 === 0 ? 0 : 1)} с`;
  }
  const mins = Math.floor(safe / 60);
  const rem = Math.round(safe % 60);
  return `${mins}м ${String(rem).padStart(2, "0")}с`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} КБ`;
  }
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} ГБ`;
}

export function parseTimeInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    return Number(trimmed);
  }
  const parts = trimmed.split(":").map(Number);
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  return null;
}

export const CLIP_TRACK_COLORS = [
  "#F97316",
  "#3B82F6",
  "#10B981",
  "#EAB308",
  "#EC4899",
  "#14B8A6",
];
