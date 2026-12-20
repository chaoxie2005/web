export function renderProfile() {
  const compact = matchMedia("(pointer: coarse), (max-width: 850px)").matches;
  const low = (navigator.hardwareConcurrency || 4) <= 4 ||
    ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 3;
  return {
    low,
    detail: low ? 16 : compact ? 24 : 36,
    pixelRatio: Math.min(devicePixelRatio, low ? 1 : compact ? 1.35 : 1.8),
    fps: low ? 24 : compact ? 30 : 60,
  };
}
