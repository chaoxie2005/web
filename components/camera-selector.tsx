import type { VisionClip, VisionCamera, VisionReview } from "@/lib/types";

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

export function isOnline(camera: VisionCamera) {
  return camera.lastSeenAt !== camera.createdAt && Date.now() - Date.parse(camera.lastSeenAt) < 15000;
}

export function CameraStatus({ cameras, review }: { cameras: VisionCamera[]; review?: VisionReview | null }) {
  return <ul className="camera-status">
    {cameras.map(camera => {
      const count = review?.clips.filter(clip => clip.cameraId === camera.id).length;
      const online = isOnline(camera);
      return <li key={camera.id} data-online={online}>
        <span className="truncate">{camera.name}</span>
        <span className="shrink-0">{online ? "在线" : "离线"}
          {review && (count ? ` · 已收到 ${count} 段` : " · 暂无片段")}
        </span>
      </li>;
    })}
  </ul>;
}
