"use client";

import { GROUP_LABELS } from "@/content/types";
import { gridDimensions } from "@/engine/grid";
import type { GameSettings, GameState } from "@/engine/types";
import { useCategories } from "./useCategories";
import { BottomBar, useCommand } from "./ui";

function Segmented<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="flex">
      {options.map(([v, label], i) => (
        <button key={v} className={`btn flex-1 ${value === v ? "btn-primary" : ""} ${i > 0 ? "border-l-0" : ""}`} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}

function Stepper({
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (n: number) => string;
  onChange: (n: number) => void;
}) {
  return (
    <div className="flex items-center">
      <button className="btn h-12 w-12 p-0 text-xl" aria-label={`Less ${label}`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>
        −
      </button>
      <div className="tabular flex h-12 min-w-24 items-center justify-center border-y border-ink px-3 text-[1.1rem] font-semibold" aria-label={label}>
        {format(value)}
      </div>
      <button className="btn h-12 w-12 p-0 text-xl" aria-label={`More ${label}`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>
        +
      </button>
    </div>
  );
}

function Field({ label, children, helper }: { label: string; children: React.ReactNode; helper?: string }) {
  return (
    <div className="flex flex-col gap-1 border-t border-ink py-3">
      <span className="label">{label}</span>
      {children}
      {helper && <span className="helper">{helper}</span>}
    </div>
  );
}

export function SetupPanel({ state, sessionId }: { state: GameState; sessionId: string }) {
  const { run, pending } = useCommand(sessionId);
  const { categories, minQuestions } = useCategories(sessionId);
  const s = state.settings;
  const n = state.players.length;
  const auto = gridDimensions(n);
  const set = (patch: Partial<GameSettings>) => run({ type: "updateSettings", settings: patch }, { quiet: false });

  const playable = (categories ?? []).filter((c) => c.playable >= minQuestions);
  const selected = new Set(s.categoryIds.length ? s.categoryIds : playable.map((c) => c.id));
  const toggleCat = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    void set({ categoryIds: next.size === playable.length ? [] : [...next] });
  };
  const groups = [...new Set(playable.map((c) => c.group))];

  return (
    <div className="flex flex-col">
      <h2 className="mb-1 text-[1.25rem] font-bold">Game setup</h2>
      <p className="helper mb-3">{n} players. Changes save as you go.</p>

      <Field label="Floor size" helper="Chosen automatically from the number of players.">
        <div className="text-[1.05rem] font-semibold">
          {auto.cols} × {auto.rows}
          {auto.rows * auto.cols > n ? ` · ${auto.rows * auto.cols - n} empty ${auto.rows * auto.cols - n === 1 ? "tile" : "tiles"}` : ""}
        </div>
      </Field>

      <Field label="Starting time">
        <Stepper label="starting time" value={s.startingTimeMs} min={5000} max={90000} step={5000} format={(v) => `${v / 1000} s`} onChange={(v) => set({ startingTimeMs: v })} />
      </Field>

      <Field label="Pass penalty">
        <Stepper label="pass penalty" value={s.passPenaltyMs} min={0} max={10000} step={1000} format={(v) => `${v / 1000} s`} onChange={(v) => set({ passPenaltyMs: v })} />
      </Field>

      <Field label="Difficulty">
        <Segmented value={s.difficulty} options={[["easy", "Easy"], ["medium", "Medium"], ["mixed", "Mixed"]]} onChange={(v) => set({ difficulty: v })} />
      </Field>

      <Field label="Starting positions">
        <Segmented value={s.positions} options={[["random", "Random"], ["manual", "Player order"]]} onChange={(v) => set({ positions: v })} />
      </Field>

      <Field label="Categories" helper={
          s.categoryMode === "assigned"
            ? "Each player gets one of these. Challengers play their opponent's category."
            : s.categoryMode === "random"
              ? "The TV shuffles and picks a category for every duel from these."
              : "You pick a category for every duel from these."
        }>
        <Segmented value={s.categoryMode} options={[["random", "Random"], ["host-choice", "Host picks"], ["assigned", "Assigned"]]} onChange={(v) => set({ categoryMode: v })} />
        <details className="mt-2">
          <summary className="font-semibold underline">
            {selected.size} of {playable.length} categories on
          </summary>
          {categories === null && <p className="helper">Loading…</p>}
          {groups.map((g) => (
            <div key={g} className="mt-2">
              <div className="section-label py-1">{GROUP_LABELS[g]}</div>
              {playable
                .filter((c) => c.group === g)
                .map((c) => (
                  <label key={c.id} className="flex min-h-11 items-center gap-3 border-t border-soft">
                    <input type="checkbox" checked={selected.has(c.id)} onChange={() => toggleCat(c.id)} />
                    <span className="flex-1">{c.name}</span>
                    <span className="helper">{c.playable}</span>
                  </label>
                ))}
            </div>
          ))}
        </details>
      </Field>

      <Field label="Randomizer">
        <Segmented value={s.randomizerMode} options={[["uniform", "Anyone"], ["unplayed-first", "New players first"]]} onChange={(v) => set({ randomizerMode: v })} />
      </Field>

      <Field label="Animation speed">
        <Segmented value={s.animationSpeed} options={[["normal", "Normal"], ["fast", "Fast"]]} onChange={(v) => set({ animationSpeed: v })} />
      </Field>

      <Field label="Sound on the TV">
        <Segmented value={s.soundEnabled ? "on" : "off"} options={[["on", "On"], ["off", "Off"]]} onChange={(v) => set({ soundEnabled: v === "on" })} />
        <label className="mt-2 flex items-center gap-3">
          <span className="helper w-24">Effects</span>
          <input type="range" className="flex-1" min={0} max={100} defaultValue={Math.round(s.sfxVolume * 100)} onPointerUp={(e) => set({ sfxVolume: Number((e.target as HTMLInputElement).value) / 100 })} />
        </label>
        <label className="flex items-center gap-3">
          <span className="helper w-24">Music</span>
          <input type="range" className="flex-1" min={0} max={100} defaultValue={Math.round(s.musicVolume * 100)} onPointerUp={(e) => set({ musicVolume: Number((e.target as HTMLInputElement).value) / 100 })} />
        </label>
      </Field>

      <BottomBar>
        <button className="btn btn-lg" onClick={() => run({ type: "backToLobby" })}>
          Back
        </button>
        <button className="btn btn-primary btn-lg" disabled={!!pending || selected.size === 0} onClick={() => run({ type: "startGame" })}>
          Start game
        </button>
      </BottomBar>
    </div>
  );
}
