"use client";

import { Menu } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { api } from "@/client/api";
import { useSession } from "@/client/session-store";
import { getHostToken, rememberSession, setHostToken } from "@/client/storage";
import { useGameSync } from "@/client/useGameSync";
import type { GameState, Stage } from "@/engine/types";
import {
  CategoryPanel,
  ChallengerPanel,
  DuelIntroPanel,
  DuelPanel,
  DuelResultPanel,
  GameOverPanel,
  GridIdlePanel,
  IntroPanel,
  OpponentPanel,
  RandomizerPanel,
  WinnerDecisionPanel,
} from "./GamePanels";
import { HostMenu } from "./HostMenu";
import { LobbyPanel } from "./LobbyPanel";
import { SetupPanel } from "./SetupPanel";
import { BottomBar, ConfirmModal, Toast, useCommand } from "./ui";

const noSubscribe = () => () => {};

const STAGE_LABEL: Record<Stage, string> = {
  LOBBY: "Lobby",
  GAME_SETUP: "Setup",
  GAME_INTRO: "Intro",
  GRID_IDLE: "Floor",
  RANDOMIZER: "Randomizer",
  CHALLENGER_SELECTED: "Challenger",
  OPPONENT_SELECTION: "Opponent",
  CATEGORY_SELECTION: "Category",
  DUEL_INTRO: "Duel intro",
  DUEL_ACTIVE: "Duel",
  DUEL_PAUSED: "Paused",
  DUEL_RESULT: "Result",
  TERRITORY_TRANSFER: "Takeover",
  WINNER_DECISION: "Winner",
  GAME_OVER: "Game over",
};

type Auth = "checking" | "ok" | "none";

function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    const get = () => {
      if (document.visibilityState === "visible") navigator.wakeLock.request("screen").then((l) => (lock = l), () => {});
    };
    get();
    document.addEventListener("visibilitychange", get);
    return () => {
      document.removeEventListener("visibilitychange", get);
      void lock?.release().catch(() => {});
    };
  }, [active]);
}

export function HostApp({ sessionId }: { sessionId: string }) {
  const [claimError, setClaimError] = useState<string | null>(null);
  const [, rerender] = useState(0);
  const hydrated = useSyncExternalStore(noSubscribe, () => true, () => false);
  const pair = useSyncExternalStore(
    noSubscribe,
    () => new URLSearchParams(window.location.search).get("pair"),
    () => null,
  );
  const token = useSyncExternalStore(
    noSubscribe,
    () => getHostToken(sessionId),
    () => null,
  );
  const auth: Auth = !hydrated || pair ? "checking" : token ? "ok" : "none";

  useEffect(() => {
    if (!pair) {
      if (getHostToken(sessionId)) rememberSession(sessionId, "host");
      return;
    }
    api<{ hostToken: string }>(`/api/sessions/${sessionId}/claim`, { method: "POST", body: JSON.stringify({ pairCode: pair }) })
      .then((r) => {
        setHostToken(sessionId, r.hostToken);
        rememberSession(sessionId, "host");
      })
      .catch((err) => {
        if (!getHostToken(sessionId)) setClaimError(err instanceof Error ? err.message : "That code did not work.");
      })
      .finally(() => {
        window.history.replaceState(null, "", `/host/${sessionId}`);
        rerender((n) => n + 1);
      });
  }, [sessionId, pair]);

  if (auth === "checking") return <Centered title="Connecting…" />;
  if (auth === "none") return <NotHost sessionId={sessionId} error={claimError} />;
  return <HostController sessionId={sessionId} />;
}

function Centered({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[560px] flex-col justify-center gap-4 px-[14px]">
      <h1 className="text-[2rem] font-extrabold uppercase">{title}</h1>
      {children}
    </main>
  );
}

function NotHost({ sessionId, error }: { sessionId: string; error: string | null }) {
  return (
    <Centered title="Not the host">
      {error && <p className="notice">{error}</p>}
      <p>This phone is not the host for game {sessionId}.</p>
      <p className="helper">Scan the QR code on the TV to take control, or ask the current host to add this phone from Host controls.</p>
      <Link href="/" className="btn btn-primary btn-lg">
        Start a new game
      </Link>
    </Centered>
  );
}

function HostController({ sessionId }: { sessionId: string }) {
  useGameSync(sessionId, "host");
  const router = useRouter();
  const raw = useSession((s) => s.state);
  const connected = useSession((s) => s.connected);
  const error = useSession((s) => s.error);
  const notFound = useSession((s) => s.notFound);
  const [menu, setMenu] = useState(false);
  const { run } = useCommand(sessionId);
  useWakeLock(true);

  if (notFound) {
    return (
      <Centered title="Game not found">
        <p className="helper">The code {sessionId} does not match a game.</p>
        <Link href="/" className="btn btn-primary btn-lg">
          Start a new game
        </Link>
      </Centered>
    );
  }
  if (!raw) return <Centered title="Loading…">{error && <p className="notice">{error}</p>}</Centered>;
  if (!("recentCommandIds" in raw)) return <NotHost sessionId={sessionId} error="Your host access has expired." />;
  const state = raw as GameState;

  async function newGame() {
    const res = await api<{ sessionId: string; hostToken: string }>("/api/sessions", { method: "POST", body: JSON.stringify({ mode: "host" }) });
    setHostToken(res.sessionId, res.hostToken);
    rememberSession(res.sessionId, "host");
    router.push(`/host/${res.sessionId}`);
  }

  const p = { state, sessionId };
  const pausedOutsideDuel = state.pausedAt !== null && state.stage !== "DUEL_PAUSED";
  let body: React.ReactNode;
  switch (state.stage) {
    case "LOBBY":
      body = <LobbyPanel {...p} />;
      break;
    case "GAME_SETUP":
      body = <SetupPanel {...p} />;
      break;
    case "GAME_INTRO":
      body = <IntroPanel {...p} />;
      break;
    case "GRID_IDLE":
      body = <GridIdlePanel {...p} />;
      break;
    case "RANDOMIZER":
      body = <RandomizerPanel {...p} />;
      break;
    case "CHALLENGER_SELECTED":
      body = <ChallengerPanel {...p} />;
      break;
    case "OPPONENT_SELECTION":
      body = <OpponentPanel {...p} />;
      break;
    case "CATEGORY_SELECTION":
      body = <CategoryPanel {...p} />;
      break;
    case "DUEL_INTRO":
      body = <DuelIntroPanel {...p} />;
      break;
    case "DUEL_ACTIVE":
      body = <DuelPanel {...p} onMore={() => setMenu(true)} />;
      break;
    case "DUEL_PAUSED":
      body = state.stageBeforePause === "DUEL_INTRO" ? <DuelIntroPanel {...p} /> : <DuelPanel {...p} onMore={() => setMenu(true)} />;
      break;
    case "DUEL_RESULT":
    case "TERRITORY_TRANSFER":
      body = <DuelResultPanel {...p} />;
      break;
    case "WINNER_DECISION":
      body = <WinnerDecisionPanel {...p} />;
      break;
    case "GAME_OVER":
      body = <GameOverPanel {...p} onNewGame={newGame} />;
      break;
  }

  return (
    <div className="min-h-dvh bg-paper">
      <header className="sticky top-0 z-30 border-b border-ink bg-paper">
        <div className="mx-auto flex max-w-[560px] items-center gap-3 px-[14px] py-2">
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="text-[1rem] leading-tight font-extrabold uppercase">The Floor</span>
            <span className="helper truncate">
              <span className="font-semibold tracking-[0.15em] text-ink">{sessionId}</span> · {STAGE_LABEL[state.stage]}
              {!connected && <span className="text-strike"> · reconnecting</span>}
            </span>
          </div>
          <button className="btn h-11 gap-2 px-3" onClick={() => setMenu(true)} aria-label="Host controls">
            <Menu size={18} /> Menu
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-[560px] px-[14px] pt-4 pb-28">
        {pausedOutsideDuel ? (
          <div className="flex flex-col gap-4 py-10 text-center">
            <h2 className="text-[2rem] font-extrabold uppercase">Paused</h2>
            <p className="helper">The TV shows a pause screen.</p>
            <BottomBar>
              <button className="btn btn-primary btn-lg" onClick={() => run({ type: "resume" })}>
                Resume
              </button>
            </BottomBar>
          </div>
        ) : (
          body
        )}
      </main>

      <HostMenu open={menu} onClose={() => setMenu(false)} state={state} sessionId={sessionId} />
      <Toast />
      <ConfirmModal />
    </div>
  );
}
