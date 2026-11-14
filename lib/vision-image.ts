import type { VisionPoint } from "@/lib/vision-geometry";

type PixelFrame = { width: number; height: number; data: Uint8ClampedArray };

/**
 * 轻量试验检测：在两帧差分里找靠近标定边线的小块白色运动目标。
 * 这只是羽毛球候选位置，不证明它已落地；必须人工看回放确认。
 */
export function findMovingShuttleCandidate(
  current: PixelFrame,
  previous: PixelFrame,
  lineA: VisionPoint,
  lineB: VisionPoint,
): VisionPoint | null {
  const { width, height } = current;
  if (width !== previous.width || height !== previous.height || width < 16 || height < 16) return null;
  const dx = lineB.x - lineA.x;
  const dy = lineB.y - lineA.y;
  const lineLength = Math.hypot(dx, dy);
  if (lineLength < 0.08) return null;
  const count = width * height;
  const marked = new Uint8Array(count);
  for (let index = 0; index < count; index += 1) {
    const offset = index * 4;
    const r = current.data[offset], g = current.data[offset + 1], b = current.data[offset + 2];
    const brightness = (r + g + b) / 3;
    const oldBrightness = (previous.data[offset] + previous.data[offset + 1] + previous.data[offset + 2]) / 3;
    if (brightness > 185 && brightness - oldBrightness > 45 && Math.max(r, g, b) - Math.min(r, g, b) < 70) marked[index] = 1;
  }
  let best: { point: VisionPoint; score: number } | null = null;
  const visited = new Uint8Array(count);
  for (let start = 0; start < count; start += 1) {
    if (!marked[start] || visited[start]) continue;
    const stack = [start];
    visited[start] = 1;
    let area = 0, sumX = 0, sumY = 0;
    while (stack.length) {
      const index = stack.pop()!;
      const x = index % width, y = Math.floor(index / width);
      area += 1; sumX += x; sumY += y;
      for (const neighbor of [index - 1, index + 1, index - width, index + width]) {
        if (neighbor < 0 || neighbor >= count || (Math.abs(neighbor - index) === 1 && Math.floor(neighbor / width) !== y)) continue;
        if (marked[neighbor] && !visited[neighbor]) { visited[neighbor] = 1; stack.push(neighbor); }
      }
    }
    if (area < 2 || area > Math.max(35, count / 700)) continue;
    const point = { x: (sumX / area + 0.5) / width, y: (sumY / area + 0.5) / height };
    const lineDistance = Math.abs(dx * (point.y - lineA.y) - dy * (point.x - lineA.x)) / lineLength;
    if (lineDistance > 0.16) continue;
    const score = 1 - lineDistance - area / count;
    if (!best || score > best.score) best = { point, score };
  }
  return best?.point ?? null;
}
