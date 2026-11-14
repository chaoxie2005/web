"use client";

import { useEffect, useMemo, useState } from "react";

import { IconArrowLeft, IconChevronRight, IconPlus, IconTrash } from "@/components/icons";
import type { PlayMood, PlaySession } from "@/lib/types";

const MOODS: Array<{ value: PlayMood; label: string; hint: string; color: string }> = [
  { value: "great", label: "状态爆棚", hint: "今天手感真好", color: "bg-volt" },
  { value: "good", label: "很顺手", hint: "越打越有感觉", color: "bg-aqua" },
  { value: "okay", label: "平常", hint: "稳定发挥的一天", color: "bg-sun" },
  { value: "tired", label: "有点累", hint: "上场就值得记录", color: "bg-flame" },
];

function localDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function moveMonth(month: string, delta: number): string {
  const [year, value] = month.split("-").map(Number);
  const date = new Date(year, value - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function monthDays(month: string): Array<string | null> {
  const [year, value] = month.split("-").map(Number);
  const first = (new Date(year, value - 1, 1).getDay() + 6) % 7;
  const count = new Date(year, value, 0).getDate();
  return [
    ...Array<string | null>(first).fill(null),
    ...Array.from({ length: count }, (_, index) => `${month}-${String(index + 1).padStart(2, "0")}`),
  ];
}

type Draft = { duration: string; mood: PlayMood; note: string };

export function PlayCalendar({ isGuest }: { isGuest: boolean }) {
  const [month, setMonth] = useState("");
  const [today, setToday] = useState("");
  const [selected, setSelected] = useState("");
  const [sessions, setSessions] = useState<PlaySession[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [retryToken, setRetryToken] = useState(0);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Draft>({ duration: "90", mood: "good", note: "" });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [successDay, setSuccessDay] = useState("");

  useEffect(() => {
    const current = localDate(new Date());
    setToday(current);
    setMonth(current.slice(0, 7));
    setSelected(current);
  }, []);

  useEffect(() => {
    if (!month) return;
    const controller = new AbortController();
    setLoading(true);
    setLoadError("");
    fetch(`/api/play-calendar?month=${encodeURIComponent(month)}`, { signal: controller.signal })
      .then(async (response) => {
        const data = await response.json() as { sessions?: PlaySession[]; error?: string };
        if (!response.ok || !data.sessions) throw new Error(data.error || "读取失败");
        setSessions(data.sessions);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLoadError(error instanceof Error ? error.message : "读取失败");
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [month, retryToken]);

  const byDay = useMemo(() => new Map(sessions.map((session) => [session.playedOn, session])), [sessions]);
  const current = byDay.get(selected);
  const totalMinutes = sessions.reduce((sum, session) => sum + session.durationMinutes, 0);
  const cells = useMemo(() => month ? monthDays(month) : [], [month]);

  function selectDay(day: string) {
    setSelected(day);
    setEditing(false);
    setFormError("");
  }

  function navigate(delta: number) {
    const next = moveMonth(month, delta);
    setMonth(next);
    setSelected(`${next}-01`);
    setEditing(false);
    setSessions([]);
  }

  function startEdit() {
    setDraft({ duration: String(current?.durationMinutes ?? 90), mood: current?.mood ?? "good", note: current?.note ?? "" });
    setFormError("");
    setEditing(true);
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !selected) return;
    const durationMinutes = Number(draft.duration);
    if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 480) {
      setFormError("打球时长需为 1–480 分钟");
      return;
    }
    setSaving(true);
    setFormError("");
    try {
      const response = await fetch(current ? `/api/play-calendar/${current.id}` : "/api/play-calendar", {
        method: current ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playedOn: selected, today: today || localDate(new Date()), durationMinutes, mood: draft.mood, note: draft.note }),
      });
      const data = await response.json() as { session?: PlaySession; error?: string };
      if (!response.ok || !data.session) throw new Error(data.error || "保存失败");
      setSessions((previous) => [...previous.filter((item) => item.id !== data.session?.id), data.session!]
        .sort((a, b) => a.playedOn.localeCompare(b.playedOn)));
      setEditing(false);
      setSuccessDay(selected);
      window.setTimeout(() => setSuccessDay((day) => day === selected ? "" : day), 700);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!current || saving || !window.confirm("删除这天的打球记录吗？")) return;
    setSaving(true);
    setFormError("");
    try {
      const response = await fetch(`/api/play-calendar/${current.id}`, { method: "DELETE" });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || "删除失败");
      setSessions((previous) => previous.filter((item) => item.id !== current.id));
      setEditing(false);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "删除失败");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="shell max-w-5xl py-7 sm:py-10">
      <div className="relative overflow-hidden rounded-3xl border border-volt/25 bg-court-900 p-5 sm:p-8">
        <div className="court-lines pointer-events-none absolute inset-0 opacity-40" />
        <div className="relative flex flex-wrap items-end justify-between gap-5">
          <div>
            <h1 className="text-2xl font-black text-chalk sm:text-3xl">打球日历</h1>
            <p className="mt-2 text-sm text-fog">每次上场，都给自己留一个小小的落点。</p>
          </div>
          <button type="button" onClick={() => {
            if (!today) return;
            const sameMonth = month === today.slice(0, 7);
            setMonth(today.slice(0, 7));
            selectDay(today);
            if (sameMonth) {
              const record = byDay.get(today);
              setDraft({ duration: String(record?.durationMinutes ?? 90), mood: record?.mood ?? "good", note: record?.note ?? "" });
              setEditing(true);
            }
          }}
            className="btn btn-primary min-h-11 focus-visible:outline-2 focus-visible:outline-volt" disabled={!today}>
            <IconPlus className="h-4 w-4" />记录今天
          </button>
        </div>
        <div className="relative mt-6 flex gap-3 border-t border-line/70 pt-5">
          <div className="min-w-28"><p className="text-xs text-fog">本月上场</p><p className="stat-num mt-1 text-2xl font-black text-volt">{sessions.length}<span className="ml-1 text-sm text-fog">天</span></p></div>
          <div><p className="text-xs text-fog">本月打球</p><p className="stat-num mt-1 text-2xl font-black">{Math.round(totalMinutes / 60 * 10) / 10}<span className="ml-1 text-sm text-fog">小时</span></p></div>
        </div>
      </div>

      {isGuest && <p className="mt-4 rounded-2xl border border-sun/25 bg-sun/5 px-4 py-3 text-sm text-sun">游客记录仅在本次身份中保留；主动退出后会一起清除。</p>}

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-[1.25fr_0.75fr]">
        <section className="panel -mx-4 rounded-none border-x-0 p-1 min-[360px]:mx-0 min-[360px]:rounded-3xl min-[360px]:border-x min-[360px]:p-3 sm:p-6" aria-label="打球日期">
          <div className="flex items-center justify-between gap-2 px-2 pb-4 sm:px-0">
            <h2 className="text-lg font-bold">{month ? `${Number(month.slice(0, 4))} 年 ${Number(month.slice(5))} 月` : "加载中…"}</h2>
            <div className="flex gap-2">
              <button type="button" onClick={() => navigate(-1)} disabled={!month || month <= "2000-01"} aria-label="上个月" className="calendar-nav"><IconArrowLeft className="h-4 w-4" /></button>
              <button type="button" onClick={() => navigate(1)} disabled={!month || month >= today.slice(0, 7)} aria-label="下个月" className="calendar-nav"><IconChevronRight className="h-4 w-4" /></button>
            </div>
          </div>
          {loadError ? <div role="alert" className="rounded-xl border border-flame/30 bg-flame/10 p-4 text-sm text-flame">{loadError}<button type="button" className="ml-3 underline" onClick={() => setRetryToken((value) => value + 1)}>重试</button></div> : null}
          <div className="grid grid-cols-7 gap-1 text-center text-xs text-fog sm:gap-2">
            {["一", "二", "三", "四", "五", "六", "日"].map((name) => <span key={name} className="py-2">{name}</span>)}
          </div>
          <div className="grid grid-cols-7 gap-1 sm:gap-2" aria-busy={loading}>
            {cells.map((day, index) => {
              if (!day) return <span key={`blank-${index}`} />;
              const record = byDay.get(day);
              const mood = MOODS.find((item) => item.value === record?.mood);
              return <button key={day} type="button" onClick={() => selectDay(day)} disabled={day > today}
                aria-label={`${day}${record ? `，打球 ${record.durationMinutes} 分钟，${mood?.label}` : "，暂无记录"}`}
                aria-pressed={selected === day}
                className={`calendar-day ${selected === day ? "calendar-day-selected" : ""} ${successDay === day ? "calendar-day-saved" : ""} ${day === today ? "calendar-day-today" : ""}`}>
                <span className="font-semibold">{Number(day.slice(-2))}</span>
                {record ? <span className={`h-1.5 w-1.5 rounded-full ${mood?.color ?? "bg-volt"}`} aria-hidden="true" /> : <span className="h-1.5" />}
              </button>;
            })}
          </div>
          <p className="mt-4 px-2 text-xs text-fog sm:px-0">点选日期记录；亮点代表当天上过场。</p>
        </section>

        <section className="panel p-5 sm:p-6" aria-label="当天记录">
          <h2 className="text-lg font-bold text-chalk">{selected ? `${Number(selected.slice(5, 7))} 月 ${Number(selected.slice(8))} 日` : "选择一天"}</h2>
          {loading ? <p className="mt-5 text-sm text-fog">正在读取这月的记录…</p> : editing ? (
            <form onSubmit={(event) => void save(event)} className="mt-5 space-y-5">
              <div>
                <label htmlFor="play-duration" className="label">打了多久（分钟）</label>
                <div className="grid grid-cols-4 gap-2">
                  {[45, 60, 90, 120].map((value) => <button key={value} type="button" onClick={() => setDraft((item) => ({ ...item, duration: String(value) }))}
                    aria-pressed={draft.duration === String(value)} className={`calendar-choice ${draft.duration === String(value) ? "calendar-choice-active" : ""}`}>{value}</button>)}
                </div>
                <input id="play-duration" type="number" inputMode="numeric" min={1} max={480} value={draft.duration}
                  onChange={(event) => setDraft((item) => ({ ...item, duration: event.target.value }))}
                  className="field mt-2 min-h-11" aria-describedby="play-duration-help" />
                <p id="play-duration-help" className="mt-1 text-xs text-fog">也可以直接填写 1 到 480 分钟。</p>
              </div>
              <fieldset>
                <legend className="label">今天的状态</legend>
                <div className="grid grid-cols-2 gap-2">
                  {MOODS.map((mood) => <button key={mood.value} type="button" onClick={() => setDraft((item) => ({ ...item, mood: mood.value }))}
                    aria-pressed={draft.mood === mood.value} className={`calendar-mood ${draft.mood === mood.value ? "calendar-choice-active" : ""}`}>
                    <span className={`h-2 w-2 shrink-0 rounded-full ${mood.color}`} /><span>{mood.label}</span>
                  </button>)}
                </div>
              </fieldset>
              <div>
                <label htmlFor="play-note" className="label">留一句话（可选）</label>
                <textarea id="play-note" value={draft.note} maxLength={100} rows={3} placeholder="比如：今天网前手感不错！"
                  onChange={(event) => setDraft((item) => ({ ...item, note: event.target.value }))} className="field resize-none" />
              </div>
              {formError ? <p role="alert" className="text-sm text-flame">{formError}</p> : null}
              <div className="flex gap-2"><button type="submit" disabled={saving} className="btn btn-primary min-h-11 flex-1">{saving ? "保存中…" : "保存这场球"}</button><button type="button" onClick={() => setEditing(false)} disabled={saving} className="btn btn-ghost min-h-11">取消</button></div>
            </form>
          ) : current ? (
            <div className="mt-5">
              <div className="rounded-2xl border border-volt/25 bg-volt/5 p-4">
                <p className="text-sm font-semibold text-volt">这天上场了</p>
                <p className="stat-num mt-2 text-3xl font-black">{current.durationMinutes}<span className="ml-1 text-sm text-fog">分钟</span></p>
                <p className="mt-2 text-sm text-chalk">{MOODS.find((item) => item.value === current.mood)?.label}</p>
                {current.note ? <p className="mt-3 whitespace-pre-wrap break-words border-t border-line/60 pt-3 text-sm text-fog">{current.note}</p> : null}
              </div>
              {formError ? <p role="alert" className="mt-3 text-sm text-flame">{formError}</p> : null}
              <div className="mt-4 flex gap-2"><button type="button" onClick={startEdit} className="btn btn-primary min-h-11 flex-1">修改记录</button><button type="button" onClick={() => void remove()} disabled={saving} aria-label="删除记录" className="btn btn-ghost min-h-11 min-w-11 px-3 text-flame"><IconTrash className="h-4 w-4" /></button></div>
            </div>
          ) : selected && selected <= today ? (
            <div className="mt-5 rounded-2xl border border-dashed border-line p-5 text-center">
              <p className="text-sm text-fog">这天还没有留下打球记录。</p>
              <button type="button" onClick={startEdit} className="btn btn-primary mt-4 min-h-11">给这天记一场</button>
            </div>
          ) : <p className="mt-5 text-sm text-fog">选择今天或过去的日期开始记录。</p>}
        </section>
      </div>
    </div>
  );
}
