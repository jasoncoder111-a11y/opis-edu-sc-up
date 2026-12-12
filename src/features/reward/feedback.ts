/**
 * 선택·완료 순간의 짧은 진동과 효과음 (브라우저 전용, 사용자 동작 핸들러에서만 호출).
 * - 진동: navigator.vibrate가 있는 기기에서만 (iOS 사파리는 지원하지 않아 조용히 넘어간다)
 * - 효과음: 설정에서 켠 경우에만. 파일 없이 WebAudio 사인파로 만든다 (번들·의존성 추가 없음)
 * 오답에도 경고음·긴 진동을 쓰지 않는다 (05_UXUI 7-2: 실패를 크게 강조하지 않기).
 */
import { readSoundEnabled } from "./soundPref";

export type RewardCue = "choice" | "choice-best" | "complete";

const VIBRATION: Record<RewardCue, number | number[]> = {
  choice: 10,
  "choice-best": 15,
  complete: [20, 60, 20],
};

/** [주파수(Hz), 시작(초), 길이(초)] — 낮은 음량의 부드러운 음 */
const NOTES: Record<RewardCue, [number, number, number][]> = {
  choice: [[523.25, 0, 0.14]],
  "choice-best": [
    [659.25, 0, 0.14],
    [880, 0.09, 0.18],
  ],
  complete: [
    [523.25, 0, 0.26],
    [659.25, 0.11, 0.26],
    [783.99, 0.22, 0.34],
  ],
};

const VOLUME = 0.05;

function vibrate(pattern: number | number[]) {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") navigator.vibrate(pattern);
  } catch {
    // 지원하지 않거나 막힌 경우 무시
  }
}

let audioCtx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (audioCtx) return audioCtx;
  const Ctor =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  audioCtx = new Ctor();
  return audioCtx;
}

function play(cue: RewardCue) {
  const ctx = audio();
  if (!ctx) return;
  if (ctx.state === "suspended") void ctx.resume();
  const now = ctx.currentTime;
  for (const [freq, start, dur] of NOTES[cue]) {
    const t0 = now + start;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(VOLUME, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }
}

export function rewardFeedback(cue: RewardCue): void {
  vibrate(VIBRATION[cue]);
  if (!readSoundEnabled()) return;
  try {
    play(cue);
  } catch {
    // 오디오를 못 쓰는 환경이면 소리 없이 진행
  }
}

/** 설정에서 켤 때 들려주는 미리듣기 */
export function previewSound(): void {
  try {
    play("choice-best");
  } catch {
    // 무시
  }
}
