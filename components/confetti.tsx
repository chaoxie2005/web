const COLORS = ["#c9f65a", "#5eead4", "#ffd447", "#ff5d62", "#f4f8f5"];

/** 纯 CSS 彩带，只在比赛结束时挂载一次；不依赖第三方动画库。 */
export function Confetti() {
  return (
    <div
      className="confetti pointer-events-none absolute inset-0 z-[15] overflow-hidden"
      aria-hidden="true"
    >
      {Array.from({ length: 56 }).map((_, index) => {
        const left = (index * 37 + 11) % 100;
        const delay = (index % 14) * 0.12;
        const duration = 2.2 + (index % 6) * 0.35;
        const width = 5 + (index % 5) * 2;
        const color = COLORS[index % COLORS.length];
        return (
          <span
            key={index}
            className="confetti-piece"
            style={{
              left: `${left}%`,
              width,
              height: width * 1.8,
              backgroundColor: color,
              animationDelay: `${delay}s`,
              animationDuration: `${duration}s`,
            }}
          />
        );
      })}
    </div>
  );
}
