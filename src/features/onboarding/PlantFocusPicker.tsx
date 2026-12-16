"use client";
import { useId, useState } from "react";
import { HQS, REACTORS, plantChoices, type HqKey, type ReactorKey } from "@/domain/plant";
import { REACTOR_UNITS, reactorLabel, type PlantFocus } from "@/domain/plantFocus";

const CHOICES = plantChoices();
type Tab = "reactor" | "plant";

const pressedCls = (on: boolean) => (on ? "border-primary bg-primary-soft" : "border-line bg-surface");
// 고른 카드 배경(primary-soft)에서는 보조 글자색 대비가 4.5:1에 못 미쳐 본문 색으로 쓴다
const subCls = (on: boolean) => `text-caption ${on ? "text-ink" : "text-ink-sub"}`;

/**
 * 내 노형 또는 내 발전소 고르기 (05_UXUI 5.1-2, docs/13 5.2·5.6절). 온보딩 2단계와 설정 카드가 같이 쓴다.
 * 탭·노형 카드는 직무 카드와 같은 button[aria-pressed], 본부는 <select>, 발전소 목록은 라디오.
 * 두 탭은 따로 고르고, 누른 버튼의 탭 값 하나만 저장한다(노형 또는 발전소 하나).
 */
export function PlantFocusPicker({
  initial,
  withEvents,
  submitLabel,
  onSubmit,
}: {
  initial: PlantFocus;
  /** 공개 사건이 있는 발전소 선택지 키 (없는 곳은 고른 뒤 안내 한 줄) */
  withEvents: readonly string[];
  submitLabel: string;
  onSubmit: (focus: PlantFocus) => void;
}) {
  const initialChoice = initial?.kind === "plant" ? CHOICES.find((c) => c.key === initial.key) : undefined;
  const [tab, setTab] = useState<Tab>(initial?.kind ?? "reactor");
  const [reactor, setReactor] = useState<ReactorKey | null>(initial?.kind === "reactor" ? initial.key : null);
  const [plant, setPlant] = useState<string | null>(initialChoice?.key ?? null);
  const [hq, setHq] = useState<HqKey>(initialChoice?.hq ?? HQS[0].key);
  const id = useId();

  const draft: PlantFocus =
    tab === "reactor" ? (reactor ? { kind: "reactor", key: reactor } : null) : plant ? { kind: "plant", key: plant } : null;
  const plantNoEvents = tab === "plant" && plant !== null && !withEvents.includes(plant);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2" role="group" aria-label="고르는 방법">
        {(
          [
            ["reactor", "노형으로"],
            ["plant", "발전소로"],
          ] as const
        ).map(([t, label]) => (
          <button
            key={t}
            type="button"
            aria-pressed={tab === t}
            onClick={() => setTab(t)}
            className={`min-h-12 rounded-button border font-semibold ${pressedCls(tab === t)}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "reactor" ? (
        <div className="space-y-3" role="group" aria-label="노형">
          {REACTORS.map((r) => (
            <button
              key={r.key}
              type="button"
              aria-pressed={reactor === r.key}
              onClick={() => setReactor(r.key)}
              className={`block min-h-12 w-full rounded-card border p-4 text-left ${pressedCls(reactor === r.key)}`}
            >
              <span className="block font-semibold">{r.label}</span>
              <span className={subCls(reactor === r.key)}>{REACTOR_UNITS[r.key]}</span>
            </button>
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          <label className="flex items-center gap-3">
            <span className="shrink-0">본부</span>
            <select
              value={hq}
              onChange={(e) => setHq(e.target.value as HqKey)}
              className="min-h-12 w-full rounded-chip border border-line bg-surface px-3"
            >
              {HQS.map((h) => (
                <option key={h.key} value={h.key}>
                  {h.label}
                </option>
              ))}
            </select>
          </label>
          <fieldset>
            <legend className="sr-only">발전소</legend>
            <div className="space-y-2">
              {CHOICES.filter((c) => c.hq === hq).map((c) => (
                <label
                  key={c.key}
                  className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-card border p-3 ${pressedCls(plant === c.key)}`}
                >
                  <input
                    type="radio"
                    name={`${id}-plant`}
                    value={c.key}
                    checked={plant === c.key}
                    onChange={() => setPlant(c.key)}
                    className="h-5 w-5 shrink-0 accent-primary"
                  />
                  <span>
                    <span className="block font-semibold">{c.label}</span>
                    <span className={subCls(plant === c.key)}>
                      {reactorLabel(c.reactor)}
                      {c.statusLabel && ` · ${c.statusLabel}`}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>
      )}

      <p aria-live="polite" className="text-caption text-ink-sub">
        {plantNoEvents ? "이 발전소는 아직 공개 사건이 없어 같은 노형 사건을 보여드려요" : ""}
      </p>

      <button
        type="button"
        disabled={!draft}
        onClick={() => draft && onSubmit(draft)}
        className="min-h-12 w-full rounded-button bg-primary font-semibold text-on-primary disabled:opacity-40"
      >
        {submitLabel}
      </button>
    </div>
  );
}
