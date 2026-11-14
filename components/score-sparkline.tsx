import type { ScoreTrendPoint } from "@/lib/types";

const VOLT = "#c9f65a";
const AQUA = "#5eead4";
const FOG = "#9db3a6";
const LINE = "#1f4436";

/**
 * 记分牌卡片上的迷你比分走势。
 *
 * 横轴是逐球时间，纵轴是跨局累计净胜分：
 * 中线上方是 A 方领先（volt），下方是 B 方领先（aqua）。
 * 用两个 clipPath 把同一条线分成上下两色，翻盘点一眼可见。
 */
export function ScoreSparkline({
  trend,
  gameBreaks,
  playerA,
  playerB,
  id,
  className = "",
}: {
  trend: ScoreTrendPoint[];
  gameBreaks: number[];
  playerA: string;
  playerB: string;
  id: string;
  className?: string;
}) {
  const uid = `spark-${id.replace(/[^a-zA-Z0-9_-]/g, "") || "board"}`;
  const width = 100;
  const height = 30;
  const pad = 3;
  const middle = height / 2;
  const last = trend[trend.length - 1];

  const leader =
    !last || last.diff === 0
      ? null
      : last.diff > 0
        ? "A"
        : "B";
  const leaderName =
    leader === "A" ? playerA : leader === "B" ? playerB : null;
  const leaderColor =
    leader === "A" ? VOLT : leader === "B" ? AQUA : FOG;

  const label =
    trend.length === 0
      ? "暂无比分走势"
      : leaderName
        ? `${leaderName} 领先`
        : "比分持平";

  if (trend.length === 0) {
    return (
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        className={`h-[30px] w-full text-fog/40 ${className}`}
        role="img"
        aria-label={label}
      >
        <line
          x1={pad}
          y1={middle}
          x2={width - pad}
          y2={middle}
          stroke="currentColor"
          strokeWidth="1.2"
          strokeDasharray="3 3"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    );
  }

  const maxAbs = trend.reduce(
    (max, point) => Math.max(max, Math.abs(point.diff)),
    1,
  );
  // 30px 高的图不需要几千个点；按步长抽样，首尾必留。
  const maxPoints = 96;
  const stride = Math.max(1, Math.ceil(trend.length / maxPoints));
  const sampled = trend
    .map((point, index) => ({ ...point, index }))
    .filter((point) => point.index % stride === 0 || point.index === trend.length - 1);
  const xAt = (index: number) =>
    trend.length > 1
      ? pad + (index / (trend.length - 1)) * (width - pad * 2)
      : width / 2;
  const yAt = (diff: number) => middle - (diff / maxAbs) * (middle - pad);

  const points = sampled.map((point) => ({
    x: xAt(point.index),
    y: yAt(point.diff),
  }));
  const linePath = points
    .map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(2)} ${point.y.toFixed(2)}`)
    .join(" ");
  const areaPath = `M${points[0].x.toFixed(2)} ${middle} ${points
    .map((point) => `L${point.x.toFixed(2)} ${point.y.toFixed(2)}`)
    .join(" ")} L${points[points.length - 1].x.toFixed(2)} ${middle} Z`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className={`h-[30px] w-full ${className}`}
      role="img"
      aria-label={label}
    >
      <defs>
        <clipPath id={`${uid}-top`}>
          <rect x="0" y="0" width={width} height={middle} />
        </clipPath>
        <clipPath id={`${uid}-bottom`}>
          <rect x="0" y={middle} width={width} height={middle} />
        </clipPath>
      </defs>

      <line
        x1="0"
        y1={middle}
        x2={width}
        y2={middle}
        stroke={FOG}
        strokeOpacity="0.25"
        strokeWidth="0.8"
        strokeDasharray="2 3"
        vectorEffect="non-scaling-stroke"
      />

      {gameBreaks
        .filter((index) => index > 0 && index < trend.length)
        .map((index) => (
          <line
            key={`break-${index}`}
            x1={xAt(index)}
            y1={2}
            x2={xAt(index)}
            y2={height - 2}
            stroke={LINE}
            strokeWidth="0.8"
            strokeDasharray="2 2"
            vectorEffect="non-scaling-stroke"
          />
        ))}

      <g clipPath={`url(#${uid}-top)`}>
        <path d={areaPath} fill={VOLT} fillOpacity="0.14" />
        <path
          d={linePath}
          fill="none"
          stroke={VOLT}
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </g>
      <g clipPath={`url(#${uid}-bottom)`}>
        <path d={areaPath} fill={AQUA} fillOpacity="0.14" />
        <path
          d={linePath}
          fill="none"
          stroke={AQUA}
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </g>

      <line
        x1={points[points.length - 1].x}
        y1={middle - 3}
        x2={points[points.length - 1].x}
        y2={middle + 3}
        stroke={leaderColor}
        strokeWidth="2"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
