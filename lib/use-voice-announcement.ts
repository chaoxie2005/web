"use client";

import { useEffect, useRef, useState } from "react";

import { buildAnnouncement, pickChineseVoice } from "@/lib/voice";
import type { BoardState } from "@/lib/types";

export const VOICE_STORAGE_KEY = "badminton.voice";

/**
 * 大屏语音播报。
 *
 * - 默认关闭，开关状态记在 localStorage；
 * - 只有比分/局分/胜负变化时才说话，轮询到相同状态不会重复；
 * - 浏览器不支持 speechSynthesis 时返回 supported=false，由调用方隐藏入口。
 */
export function useVoiceAnnouncement(state: BoardState, storageKey = VOICE_STORAGE_KEY, active = true) {
  const [enabled, setEnabled] = useState(false);
  const [supported, setSupported] = useState(false);
  const previous = useRef<BoardState | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const voices = useRef<SpeechSynthesisVoice[]>([]);

  // Chrome 首次调用 getVoices() 常返回空数组，音色列表就绪后会触发 voiceschanged。
  // 缓存一份最新的列表，播报时优先使用，保证中文音色能选中。
  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const synth = window.speechSynthesis;
    const refresh = () => {
      const list = synth.getVoices();
      if (list.length > 0) voices.current = list;
    };
    refresh();
    synth.addEventListener("voiceschanged", refresh);
    return () => synth.removeEventListener("voiceschanged", refresh);
  }, []);

  useEffect(() => {
    const available =
      typeof window !== "undefined" && "speechSynthesis" in window;
    setSupported(available);
    if (available && active) {
      try {
        if (window.localStorage.getItem(storageKey) === "1") {
          setEnabled(true);
        }
      } catch {
        // 隐私模式等场景读不到 localStorage，按默认关闭处理
      }
    }
    setHydrated(true);
  }, [active, storageKey]);

  useEffect(() => {
    if (!hydrated || !active || typeof window === "undefined") return;
    try {
      window.localStorage.setItem(storageKey, enabled ? "1" : "0");
    } catch {
      // ignore
    }
    if (!enabled) {
      window.speechSynthesis?.cancel();
    }
  }, [enabled, active, storageKey, hydrated]);

  useEffect(() => {
    const previousState = previous.current;
    previous.current = state;
    if (!enabled || !supported || !active) return;
    const line = buildAnnouncement(previousState, state);
    if (!line) return;
    const serve = storageKey !== VOICE_STORAGE_KEY && state.status === "live" && !state.pendingGame
      ? `，${state.serving === "A" ? state.playerA : state.playerB}发球` : "";
    speak(line + serve);
  }, [state, enabled, supported, active, storageKey]);

  function speak(line: string) {
    if (typeof window === "undefined") return;
    const synth = window.speechSynthesis;
    if (!synth || typeof window.SpeechSynthesisUtterance !== "function") return;
    try {
      synth.cancel();
      const utterance = new window.SpeechSynthesisUtterance(line);
      utterance.lang = "zh-CN";
      utterance.rate = 1;
      utterance.pitch = 1;
      utterance.volume = 1;
      const voice = pickChineseVoice(
        voices.current.length > 0 ? voices.current : synth.getVoices(),
      );
      if (voice) utterance.voice = voice;
      synth.speak(utterance);
    } catch {
      // 语音失败不应影响计分
    }
  }

  function canSpeak(): boolean {
    return (
      typeof window !== "undefined" &&
      "speechSynthesis" in window &&
      typeof window.SpeechSynthesisUtterance === "function"
    );
  }

  function enable(): boolean {
    if (!canSpeak()) return false;
    if (!enabled) {
      setEnabled(true);
      // 直接在用户手势里播一句，顺便解锁 iOS 等浏览器的语音权限。
      speak("语音播报已开启");
    }
    return true;
  }

  function toggle(): boolean {
    if (!canSpeak()) return false;
    if (enabled) {
      setEnabled(false);
      window.speechSynthesis?.cancel();
    } else {
      enable();
    }
    return true;
  }

  return { enabled, supported, enable, toggle };
}
