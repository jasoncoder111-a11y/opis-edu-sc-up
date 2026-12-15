"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { JobMode } from "@/domain/scenario";
import { useProgress } from "@/features/progress/useProgress";

const MODES: { mode: JobMode; icon: string; label: string; desc: string }[] = [
  { mode: "operator", icon: "🎛", label: "운전원", desc: "주제어실·경보·운전변수" },
  { mode: "maintenance", icon: "🔧", label: "정비원", desc: "현장작업·작업계획·HPJB" },
  { mode: "other", icon: "📋", label: "기타", desc: "방사선·관리·신입" },
];

export function JobModePicker() {
  const [progress, save] = useProgress();
  const [picked, setPicked] = useState<JobMode | null>(null);
  const router = useRouter();
  const current = picked ?? progress.jobMode;
  return (
    <div className="space-y-3">
      {MODES.map((m) => (
        <button
          key={m.mode}
          type="button"
          aria-pressed={current === m.mode}
          onClick={() => setPicked(m.mode)}
          className={`flex w-full items-center gap-4 rounded-card border p-4 text-left ${
            current === m.mode ? "border-primary bg-primary-soft" : "border-line bg-surface"
          }`}
        >
          <span aria-hidden className="text-2xl">
            {m.icon}
          </span>
          <span>
            <span className="block font-semibold">{m.label}</span>
            <span className="text-caption text-ink-sub">{m.desc}</span>
          </span>
        </button>
      ))}
      <button
        type="button"
        disabled={!current}
        onClick={() => {
          if (!current) return;
          save({ ...progress, jobMode: current });
          router.push("/");
        }}
        className="mt-4 min-h-12 w-full rounded-button bg-primary font-semibold text-on-primary disabled:opacity-40"
      >
        시작하기
      </button>
    </div>
  );
}
