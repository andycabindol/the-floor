"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useSyncExternalStore } from "react";
import { api } from "@/client/api";
import { RECENT_KEY, type RecentSession, recentSessions, rememberSession, setHostToken, setPairCode } from "@/client/storage";

const noSubscribe = () => () => {};

type Created = { sessionId: string; hostToken: string | null; pairCode: string | null };

export default function Home() {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const recentRaw = useSyncExternalStore(
    noSubscribe,
    () => localStorage.getItem(RECENT_KEY),
    () => null,
  );
  const recent: RecentSession[] = useMemo(() => (recentRaw ? recentSessions() : []), [recentRaw]);

  async function create(mode: "host" | "display") {
    setBusy(mode);
    setError(null);
    try {
      const res = await api<Created>("/api/sessions", { method: "POST", body: JSON.stringify({ mode }) });
      if (mode === "host" && res.hostToken) {
        setHostToken(res.sessionId, res.hostToken);
        router.push(`/host/${res.sessionId}`);
      } else {
        setPairCode(res.sessionId, res.pairCode);
        rememberSession(res.sessionId, "display");
        router.push(`/display/${res.sessionId}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create a game.");
      setBusy(null);
    }
  }

  function openDisplay(e: React.FormEvent) {
    e.preventDefault();
    const id = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (id.length < 4) return setError("Enter the game code shown on the host phone.");
    rememberSession(id, "display");
    router.push(`/display/${id}`);
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-[560px] flex-col gap-8 px-[14px] py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-[clamp(3rem,16vw,5.5rem)] leading-none font-extrabold uppercase tracking-tight">The Floor</h1>
        <p className="text-xl font-normal">Christmas edition — territory and trivia for the whole family.</p>
        <p className="helper">One phone hosts. A TV or laptop shows the floor. All categories are Christmas-themed.</p>
      </header>

      <section className="flex flex-col gap-[10px]">
        <h3 className="section-label">Start</h3>
        <button className="btn btn-primary btn-lg" disabled={!!busy} onClick={() => create("host")}>
          {busy === "host" ? "Creating…" : "Host a new game on this phone"}
        </button>
        <button className="btn btn-lg" disabled={!!busy} onClick={() => create("display")}>
          {busy === "display" ? "Creating…" : "Use this screen as the TV"}
        </button>
        <p className="helper">On the TV option, scan the QR code with your phone to become the host.</p>
      </section>

      <section className="flex flex-col gap-[10px]">
        <h3 className="section-label">Connect a TV to a game</h3>
        <form className="flex gap-[10px]" onSubmit={openDisplay}>
          <input
            className="input uppercase tracking-[0.2em]"
            placeholder="Game code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoCapitalize="characters"
            autoComplete="off"
            maxLength={12}
          />
          <button className="btn shrink-0 whitespace-nowrap" type="submit">
            Open display
          </button>
        </form>
      </section>

      {error && <p className="notice">{error}</p>}

      {recent.length > 0 && (
        <section className="flex flex-col">
          <h3 className="section-label mb-2">Resume</h3>
          {recent.map((s) => (
            <Link
              key={`${s.role}-${s.id}`}
              href={s.role === "host" ? `/host/${s.id}` : `/display/${s.id}`}
              className="flex items-center justify-between border-t border-ink py-3 text-[1.1rem] font-semibold"
            >
              <span className="tracking-[0.15em]">{s.id}</span>
              <span className="helper">{s.role === "host" ? "Host controller" : "TV display"}</span>
            </Link>
          ))}
        </section>
      )}

      <footer className="mt-auto flex gap-4 pt-6">
        <Link className="btn-link helper" href="/admin">
          Question library
        </Link>
        <Link className="btn-link helper" href="/credits">
          Image credits
        </Link>
      </footer>
    </main>
  );
}
