import { serviceCourtForScore } from "@/lib/service-court";
import type { Side } from "@/lib/types";

const VOLT = "#c9f65a";
const AQUA = "#5eead4";
const LINE = "#9db3a6";

/**
 * 发球区小地图：
 * 下半场是发球方，上半场是接发球方；高亮发球区与斜对角的接发区。
 * 单打和双打的发球区左右规则一致，双打只是接发球人不同。
 */
export function ServiceCourt({
  serverScore,
  side,
  className = "h-10 w-[30px]",
}: {
  serverScore: number;
  side: Side;
  className?: string;
}) {
  const court = serviceCourtForScore(serverScore);
  const serverColor = side === "A" ? VOLT : AQUA;
  const receiverColor = side === "A" ? AQUA : VOLT;
  const right = court === "right";

  const serverBox = right
    ? { x: 24, y: 44, width: 22, height: 12 }
    : { x: 2, y: 44, width: 22, height: 12 };
  const receiverBox = right
    ? { x: 2, y: 8, width: 22, height: 12 }
    : { x: 24, y: 8, width: 22, height: 12 };
  const serverCenter = { x: right ? 35 : 13, y: 50 };
  const receiverCenter = { x: right ? 13 : 35, y: 14 };
  const label = `发球方在${right ? "右" : "左"}发球区，接发球方在斜对角`;

  return (
    <svg
      viewBox="0 0 48 64"
      className={className}
      role="img"
      aria-label={label}
      data-court={court}
    >
      <title>{label}</title>

      {/* 球场底色 */}
      <rect
        x="1"
        y="1"
        width="46"
        height="62"
        rx="2"
        fill="#04100b"
        fillOpacity="0.55"
        stroke={LINE}
        strokeOpacity="0.75"
        strokeWidth="1.2"
      />

      {/* 球网 */}
      <line x1="1" y1="32" x2="47" y2="32" stroke={LINE} strokeOpacity="0.85" strokeWidth="1.4" />
      <line
        x1="1"
        y1="33.4"
        x2="47"
        y2="33.4"
        stroke={LINE}
        strokeOpacity="0.3"
        strokeWidth="0.8"
        strokeDasharray="1 1"
      />

      {/* 前发球线与双打后发球线 */}
      <line x1="1" y1="20" x2="47" y2="20" stroke={LINE} strokeOpacity="0.6" strokeWidth="1" />
      <line x1="1" y1="44" x2="47" y2="44" stroke={LINE} strokeOpacity="0.6" strokeWidth="1" />
      <line
        x1="1"
        y1="8"
        x2="47"
        y2="8"
        stroke={LINE}
        strokeOpacity="0.45"
        strokeWidth="0.8"
        strokeDasharray="2 2"
      />
      <line
        x1="1"
        y1="56"
        x2="47"
        y2="56"
        stroke={LINE}
        strokeOpacity="0.45"
        strokeWidth="0.8"
        strokeDasharray="2 2"
      />

      {/* 中线：从前往后，把发球区分成左右 */}
      <line x1="24" y1="2" x2="24" y2="20" stroke={LINE} strokeOpacity="0.55" strokeWidth="0.9" />
      <line x1="24" y1="44" x2="24" y2="62" stroke={LINE} strokeOpacity="0.55" strokeWidth="0.9" />

      {/* 发球方半场 */}
      <rect
        {...serverBox}
        fill={serverColor}
        fillOpacity="0.45"
        stroke={serverColor}
        strokeOpacity="1"
        strokeWidth="1.3"
        rx="0.8"
      />

      {/* 斜对角接发区 */}
      <rect
        {...receiverBox}
        fill={receiverColor}
        fillOpacity="0.22"
        stroke={receiverColor}
        strokeOpacity="0.85"
        strokeWidth="1"
        rx="0.8"
      />

      {/* 发球方向 */}
      <line
        x1={serverCenter.x}
        y1={serverCenter.y}
        x2={receiverCenter.x}
        y2={receiverCenter.y}
        stroke={serverColor}
        strokeOpacity="0.85"
        strokeWidth="1.1"
        strokeDasharray="2.5 2"
      />
      <circle cx={serverCenter.x} cy={serverCenter.y} r="1.8" fill={serverColor} />
      <circle
        cx={receiverCenter.x}
        cy={receiverCenter.y}
        r="1.5"
        fill="none"
        stroke={receiverColor}
        strokeWidth="1"
      />
    </svg>
  );
}
