export function ScoreFlip({ score, className = "" }: { score: number; className?: string }) {
  return (
    <span className={`score-flip stat-num ${className}`} aria-live="polite" aria-atomic="true">
      <span key={score}>{score}</span>
    </span>
  );
}
