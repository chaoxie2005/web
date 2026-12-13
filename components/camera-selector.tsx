import type { VisionClip } from "@/lib/types";

export function CameraSelector({ clips, selected, choose }: {
  clips: VisionClip[];
  selected: VisionClip;
  choose: (clip: VisionClip) => void;
}) {
  const cameras = new Map(clips.map(clip => [clip.cameraId, clip.cameraName]));
  return <div className="replay-controls" aria-label="选择机位">
    {Array.from(cameras, ([id, name]) => <button type="button" key={id}
      aria-pressed={id === selected.cameraId}
      onClick={() => choose(clips.find(c => c.cameraId === id && c.part === selected.part)
        ?? clips.find(c => c.cameraId === id)!)}>
      {name}
    </button>)}
  </div>;
}
