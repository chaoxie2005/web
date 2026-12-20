"use client";

import { useEffect, useRef, useState } from "react";

export function SceneLoader() {
  const target = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  const [available, setAvailable] = useState(false);
  const scene = useRef<ReturnType<typeof import("./badminton-scene").mountScene> | null>(null);
  const isPaused = useRef(false);
  useEffect(() => {
    const host = target.current!;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    if (!window.WebGL2RenderingContext || !window.IntersectionObserver ||
        (navigator as Navigator & {connection?: {saveData?: boolean}}).connection?.saveData) return;
    let visible = false, generation = 0;
    const fallback = () => {
      scene.current?.dispose();
      scene.current = null;
      setAvailable(false);
    };
    let timer: number;
    const update = () => {
      const token = ++generation;
      clearTimeout(timer);
      if (motion.matches) return fallback();
      const running = visible && !document.hidden && !isPaused.current;
      if (scene.current) return scene.current.running(running);
      if (!running) return;
      timer = window.setTimeout(async () => {
        try {
          const { mountScene } = await import("./badminton-scene");
          if (generation !== token) return;
          scene.current = mountScene(host, fallback);
          setAvailable(true);
        } catch { setAvailable(false); }
      }, 180);
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    });
    observer.observe(host);
    motion.addEventListener("change", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      generation++;
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
      motion.removeEventListener("change", update);
      clearTimeout(timer);
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);
  return <div className="arena">
    <div className="arena-stage" ref={target} aria-hidden="true">
      <svg viewBox="0 0 460 320" fill="none">
        <g transform="translate(236 200) rotate(48)">
          <path d="M-21 0 -65 -164 Q0 -196 65 -164L21 0Z" fill="#f6ffff" fillOpacity=".14" stroke="#cef7ee"/>
          {Array.from({length:11},(_,i)=><path key={i} d={`M${i*4-20} 0 L${i*12-60} ${-164-Math.sin(i*.314)*14}`} stroke="#f2ffff" strokeWidth="3"/>)}
          <path d="M-30 -32H30M-33 -43H33" stroke="white" strokeWidth="4"/>
          <path d="M-23 0H23V12A23 23 0 0 1 -23 12Z" fill="#fff"/>
          <path d="M-23 2H23" stroke="#c2fb42" strokeWidth="7"/>
        </g>
      </svg>
    </div>
    {available && <div className="arena-controls motion-reduce:hidden">
      {!paused && <button type="button" onClick={() => scene.current?.swing()}>扣杀</button>}
      <button type="button" onClick={() => {
        isPaused.current = !paused;
        setPaused(!paused);
        scene.current?.running(paused);
      }}>
      {paused ? "播放动画" : "暂停动画"}
      </button>
    </div>}
  </div>;
}
