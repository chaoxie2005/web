const presets = [
  { label: "快速单打", points: 11, games: 1, doubles: false },
  { label: "双打练习", points: 15, games: 1, doubles: true },
  { label: "标准单打", points: 21, games: 3, doubles: false },
  { label: "标准双打", points: 21, games: 3, doubles: true },
];

export function MatchPresets({ apply }: { apply: (preset: typeof presets[number]) => void }) {
  return <fieldset>
    <legend className="label">快捷模板</legend>
    <div className="match-presets grid grid-cols-2 gap-2 sm:grid-cols-4">
      {presets.map(preset => (
        <button key={preset.label} type="button" onClick={() => apply(preset)}>
          <strong>{preset.label}</strong>
          <span>{preset.points} 分 · {preset.games === 1 ? "单局" : "三局两胜"}</span>
        </button>
      ))}
    </div>
  </fieldset>;
}
