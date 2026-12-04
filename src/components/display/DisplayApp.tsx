"use client";

import { jump } from "../jump";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { api } from "@/client/api";
import { sound } from "@/client/audio";
import { useQr, useShareOrigin } from "@/client/links";
import { serverNow, useSession } from "@/client/session-store";
import { getPairCode, rememberSession } from "@/client/storage";
import { useGameSync } from "@/client/useGameSync";
import { useServerNow } from "@/client/useNow";
import type { PublicState, Stage } from "@/engine/types";
import { DuelScene } from "./DuelScene";
import { FloorScene } from "./FloorScene";
import { LobbyScene } from "./LobbyScene";
import { VictoryScene } from "./VictoryScene";
import { VsScene } from "./VsScene";

const noSubscribe = () => () => {};

const ANIMATED: Stage[] = ["GAME_INTRO", "RANDOMIZER", "DUEL_INTRO", "DUEL_ACTIVE", "DUEL_PAUSED", "DUEL_RESULT", "TERRITORY_TRANSFER", "GAME_OVER", "OPPONENT_SELECTION", "CHALLENGER_SELECTED", "WINNER_DECISION"];

function musicFor(stage: Stage): "calm" | "tense" | null {
  if (stage === "DUEL_ACTIVE") return "tense";
  if (stage === "LOBBY" || stage === "GAME_SETUP" || stage === "GRID_IDLE" || stage === "WINNER_DECISION" || stage === "GAME_OVER") return "calm";
  return null;
}

/** Plays every new sound cue exactly once, scheduled at its server time. */
function useCues(state: PublicState | null) {
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!state) return;
    if (!seen.current) {
      seen.current = new Set(state.cues.map((c) => c.id));
      return;
    }
    const now = serverNow();
    for (const cue of state.cues) {
      if (seen.current.has(cue.id)) continue;
      seen.current.add(cue.id);
      if (cue.at < now - 2500) continue;
      sound.play(cue.sound, (cue.at - now) / 1000);
    }
  }, [state]);
}

/** Preloads every image in the duel's pool and reports ones that fail so they are skipped. */
function usePreload(state: PublicState | null, sessionId: string) {
  const done = useRef<Set<string>>(new Set());
  useEffect(() => {
    const items = state?.duel?.preload ?? [];
    const broken: string[] = [];
    let pending = 0;
    let alive = true;
    for (const item of items) {
      if (done.current.has(item.url)) continue;
      done.current.add(item.url);
      pending++;
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        if (img.naturalWidth < 50) broken.push(item.id);
        if (--pending === 0) flush();
      };
      img.onerror = () => {
        broken.push(item.id);
        if (--pending === 0) flush();
      };
      img.src = item.url;
    }
    function flush() {
      if (!alive || !broken.length) return;
      void api(`/api/sessions/${sessionId}/command`, {
        method: "POST",
        body: JSON.stringify({ command: { type: "reportBroken", questionIds: broken } }),
      }).catch(() => {});
    }
    return () => {
      alive = false;
    };
  }, [state?.duel?.id, state?.duel?.preload, sessionId]);
}

export function DisplayApp({ sessionId }: { sessionId: string }) {
  useGameSync(sessionId, "display");
  const state = useSession((s) => s.state) as PublicState | null;
  const connected = useSession((s) => s.connected);
  const notFound = useSession((s) => s.notFound);
  const [audioOn, setAudioOn] = useState(false);
  const [, rerender] = useState(0);
  const muted = useSyncExternalStore(
    noSubscribe,
    () => sound.muted,
    () => false,
  );
  const pairCode = useSyncExternalStore(
    noSubscribe,
    () => getPairCode(sessionId),
    () => null,
  );
  const origin = useShareOrigin();
  const animating = !!state && (ANIMATED.includes(state.stage) || state.pausedAt !== null);
  const now = useServerNow(true, animating ? 0 : 250);

  useCues(state);
  usePreload(state, sessionId);

  useEffect(() => {
    rememberSession(sessionId, "display");
  }, [sessionId]);

  const nonce = useRef<number | null>(null);
  useEffect(() => {
    if (!state) return;
    if (nonce.current !== null && state.displayNonce !== nonce.current) window.location.reload();
    nonce.current = state.displayNonce;
  }, [state]);

  useEffect(() => {
    if (!state) return;
    sound.setLevels(state.settings.soundEnabled, state.settings.sfxVolume, state.settings.musicVolume);
    sound.setMusic(state.pausedAt !== null ? null : musicFor(state.stage));
  }, [state, audioOn]);

  useEffect(() => {
    const unlock = async () => {
      await sound.unlock();
      setAudioOn(sound.unlocked);
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  const pairUrl = pairCode && state && !state.hostClaimed && origin ? `${origin}/host/${sessionId}?pair=${encodeURIComponent(pairCode)}` : null;
  const qr = useQr(pairUrl, 320);

  if (notFound) {
    return (
      <div className="tv flex flex-col items-center justify-center gap-4 text-center">
        <div className="tv-hero" style={{ fontSize: "clamp(2rem, 6vw, 6rem)" }}>
          Game not found
        </div>
        <p className="tv-label">Check the game code: {sessionId}</p>
      </div>
    );
  }
  if (!state) {
    return (
      <div className="tv flex items-center justify-center">
        <div className="tv-label">Connecting…</div>
      </div>
    );
  }

  let scene: React.ReactNode;
  switch (state.stage) {
    case "LOBBY":
    case "GAME_SETUP":
      scene = <LobbyScene state={state} label={state.stage === "LOBBY" ? "Waiting for players" : "Getting ready"} qr={qr} shareUrl={pairUrl ?? origin} />;
      break;
    case "GAME_INTRO":
    case "GRID_IDLE":
    case "RANDOMIZER":
    case "CHALLENGER_SELECTED":
    case "OPPONENT_SELECTION":
    case "TERRITORY_TRANSFER":
    case "WINNER_DECISION":
      scene = state.grid ? <FloorScene state={state} now={now} /> : null;
      break;
    case "CATEGORY_SELECTION":
    case "DUEL_INTRO":
      scene = <VsScene state={state} now={now} />;
      break;
    case "DUEL_PAUSED":
      scene = state.duel && state.stageBeforePause === "DUEL_INTRO" && state.duel.countdownStartedAt === null ? <VsScene state={state} now={now} /> : <DuelScene state={state} now={now} />;
      break;
    case "DUEL_ACTIVE":
    case "DUEL_RESULT":
      scene = <DuelScene state={state} now={now} />;
      break;
    case "GAME_OVER":
      scene = <VictoryScene state={state} now={now} />;
      break;
  }

  const sceneKey = ["DUEL_ACTIVE", "DUEL_PAUSED", "DUEL_RESULT"].includes(state.stage)
    ? "duel"
    : ["CATEGORY_SELECTION", "DUEL_INTRO"].includes(state.stage)
      ? "vs"
      : ["LOBBY", "GAME_SETUP"].includes(state.stage)
        ? "lobby"
        : state.stage === "GAME_OVER"
          ? "over"
          : "floor";

  const globalPause = state.pausedAt !== null && !state.stage.startsWith("DUEL");

  return (
    <div className="tv" style={{ cursor: "default" }}>
      <AnimatePresence mode="wait">
        <motion.div key={sceneKey} className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={jump(0.35)}>
          {scene}
        </motion.div>
      </AnimatePresence>

      <AnimatePresence>
        {globalPause && (
          <motion.div className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-white/90" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="tv-hero" style={{ fontSize: "clamp(3rem, 9vw, 9rem)" }}>
              Paused
            </div>
            <div className="tv-label mt-[1vh]">The host will resume shortly</div>
          </motion.div>
        )}
      </AnimatePresence>

      {!audioOn && (
        <div className="absolute right-3 bottom-3 z-50 border border-ink bg-paper px-3 py-1.5 text-[12px] font-semibold">Click anywhere to enable sound</div>
      )}

      <div className="absolute top-2 right-3 z-50 flex gap-3 text-[12px] opacity-50 hover:opacity-100">
        <button
          onClick={() => {
            if (document.fullscreenElement) void document.exitFullscreen();
            else void document.documentElement.requestFullscreen().catch(() => {});
          }}
        >
          Full screen
        </button>
        <button
          onClick={() => {
            sound.setMuted(!sound.muted);
            rerender((n) => n + 1);
          }}
        >
          {muted ? "Unmute" : "Mute"}
        </button>
      </div>

      {!connected && <div className="absolute bottom-2 left-3 z-50 text-[12px] text-dim">Reconnecting…</div>}
    </div>
  );
}
