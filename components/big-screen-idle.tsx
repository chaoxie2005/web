import { SceneLoader } from "@/components/three/scene-loader";
import { BoardQr } from "@/components/board-qr";
import { IconSpeaker } from "@/components/icons";
import { bestOfLabel } from "@/lib/scoring";
import type { BoardState, Side } from "@/lib/types";

export function BigScreenIdle({
  state,
  canEdit,
  controllerUrl,
  hidden = false,
  voiceEnabled,
  voiceSupported,
  onEnableVoice,
  onPoint,
}: {
  state: BoardState;
  canEdit: boolean;
  controllerUrl: string;
  hidden?: boolean;
  voiceEnabled: boolean;
  voiceSupported: boolean;
  onEnableVoice: () => void;
  onPoint: (side: Side) => void;
}) {
  const serverName = state.serving === "A" ? state.playerA : state.playerB;

  let host = "";
  try {
    host = controllerUrl ? new URL(controllerUrl).hostname : "";
  } catch {
    host = "";
  }
  const localAddress =
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host === "[::1]";

  return (
    <section
      className="big-screen-idle"
      hidden={hidden}
      aria-label="等待开球"
    >
      <div className="big-screen-idle-copy">
        {!hidden && <SceneLoader />}
        <span className="chip border-volt/30 bg-volt/10 text-volt">
          准备开球
        </span>
        <h2 className="big-screen-idle-title">
          <span className="text-volt">{state.playerA}</span>
          <span className="mx-2 text-fog/40 sm:mx-3">VS</span>
          <span className="text-aqua">{state.playerB}</span>
        </h2>
        <p className="big-screen-idle-meta">
          {state.targetScore} 分制 · {bestOfLabel(state.bestOf)} ·{" "}
          {serverName} 先发球
        </p>

        {canEdit ? (
          <div className="mt-1 flex flex-wrap justify-center gap-2 sm:justify-start">
            {(["A", "B"] as const).map((side) => (
              <button
                key={side}
                type="button"
                onClick={() => onPoint(side)}
                className={`min-h-12 rounded-2xl px-5 py-3 text-sm font-extrabold text-ink transition active:scale-[0.98] ${
                  side === "A"
                    ? "bg-volt shadow-[0_14px_34px_-16px_rgba(201,246,90,0.8)]"
                    : "bg-aqua shadow-[0_14px_34px_-16px_rgba(94,234,212,0.8)]"
                }`}
              >
                {side === "A" ? state.playerA : state.playerB} +1 开球
              </button>
            ))}
          </div>
        ) : (
          <p className="text-xs text-fog">
            等待场上开球，比分和语音会实时同步到这块大屏。
          </p>
        )}

        {voiceSupported && !voiceEnabled && (
          <button
            type="button"
            onClick={onEnableVoice}
            className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-fog underline-offset-4 transition hover:text-chalk hover:underline"
          >
            <IconSpeaker className="h-4 w-4" />
            开启中文语音播报
          </button>
        )}
        {voiceEnabled && (
          <p className="flex items-center gap-1.5 text-xs text-volt">
            <IconSpeaker className="h-4 w-4" />
            语音播报已开启
          </p>
        )}
      </div>

      {controllerUrl ? (
        <div className="big-screen-idle-qr">
          <div className="rounded-2xl bg-chalk p-2.5 shadow-[0_20px_60px_-20px_rgba(0,0,0,0.8)]">
            <BoardQr value={controllerUrl} className="h-full w-full" />
          </div>
          <p className="mt-2 text-xs font-semibold text-chalk">
            扫码计分 / 围观
          </p>
          <p className="mt-0.5 max-w-44 truncate text-[10px] text-fog/60">
            {controllerUrl.replace(/^https?:\/\//, "")}
          </p>
          {localAddress && (
            <p className="mt-1 max-w-44 text-[10px] leading-relaxed text-sun/80">
              当前是本机地址，手机扫码请用局域网或线上域名
            </p>
          )}
        </div>
      ) : null}
    </section>
  );
}
