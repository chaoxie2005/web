import qrcode from "qrcode-generator";

/**
 * 生成内联 SVG 二维码，不依赖 canvas 或外部图片服务。
 * 大屏待机时用它把控制台链接递给手机。
 */
export function BoardQr({
  value,
  className,
  label = "扫码打开记分牌控制台",
}: {
  value: string;
  className?: string;
  label?: string;
}) {
  if (!value) return null;

  let modules = 0;
  let path = "";
  try {
    const qr = qrcode(0, "M");
    qr.addData(value);
    qr.make();
    modules = qr.getModuleCount();
    const margin = 2;
    const cells: string[] = [];
    for (let row = 0; row < modules; row += 1) {
      for (let col = 0; col < modules; col += 1) {
        if (qr.isDark(row, col)) {
          cells.push(`M${col + margin} ${row + margin}h1v1h-1z`);
        }
      }
    }
    path = cells.join("");
    modules += margin * 2;
  } catch {
    // 内容过长等极端情况直接不显示，避免影响大屏
    return null;
  }

  return (
    <svg
      viewBox={`0 0 ${modules} ${modules}`}
      className={className}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
    >
      <rect width={modules} height={modules} fill="#f4f8f5" />
      <path d={path} fill="#04100b" />
    </svg>
  );
}
