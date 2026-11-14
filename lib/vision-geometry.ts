export type VisionPoint = { x: number; y: number };
export type LineCall = "in" | "out" | "uncertain";

/** 图像坐标以 0..1 表示。边线附近留出容错区，避免人工点选误差冒充精确鹰眼。 */
export function classifyLine(
  a: VisionPoint,
  b: VisionPoint,
  inside: VisionPoint,
  landing: VisionPoint,
  tolerance = 0.018,
): LineCall {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (length < 0.08) return "uncertain";
  const side = (point: VisionPoint) => (dx * (point.y - a.y) - dy * (point.x - a.x)) / length;
  const insideSide = side(inside);
  const landingSide = side(landing);
  if (Math.abs(insideSide) < tolerance * 2 || Math.abs(landingSide) < tolerance) return "uncertain";
  return Math.sign(insideSide) === Math.sign(landingSide) ? "in" : "out";
}
