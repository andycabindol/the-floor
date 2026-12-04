const hostKey = (id: string) => `floor:host:${id}`;
const pairKey = (id: string) => `floor:pair:${id}`;
export const RECENT_KEY = "floor:recent";
const RECENT = RECENT_KEY;

export function getHostToken(id: string): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(hostKey(id));
}

export function setHostToken(id: string, token: string) {
  localStorage.setItem(hostKey(id), token);
  rememberSession(id, "host");
}

export function getPairCode(id: string): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(pairKey(id));
}

export function setPairCode(id: string, code: string | null) {
  if (code) localStorage.setItem(pairKey(id), code);
  else localStorage.removeItem(pairKey(id));
}

export type RecentSession = { id: string; role: "host" | "display"; at: number };

export function rememberSession(id: string, role: RecentSession["role"]) {
  const list = recentSessions().filter((s) => !(s.id === id && s.role === role));
  list.unshift({ id, role, at: Date.now() });
  localStorage.setItem(RECENT, JSON.stringify(list.slice(0, 6)));
}

export function recentSessions(): RecentSession[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(RECENT) ?? "[]");
  } catch {
    return [];
  }
}
