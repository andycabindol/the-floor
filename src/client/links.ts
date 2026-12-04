"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

const noSubscribe = () => () => {};

/** Origin that other devices on the network can reach (swaps localhost for the LAN address). */
export function useShareOrigin(): string {
  const here = useSyncExternalStore(
    noSubscribe,
    () => window.location.origin,
    () => "",
  );
  const [lan, setLan] = useState<string | null>(null);
  useEffect(() => {
    const { protocol, hostname, port } = window.location;
    if (hostname !== "localhost" && hostname !== "127.0.0.1") return;
    fetch("/api/lan")
      .then((r) => r.json())
      .then((d: { ips: string[] }) => {
        if (d.ips[0]) setLan(`${protocol}//${d.ips[0]}${port ? `:${port}` : ""}`);
      })
      .catch(() => {});
  }, []);
  return lan ?? here;
}

export function useQr(text: string | null, size = 256): string | null {
  const [qr, setQr] = useState<{ key: string; url: string } | null>(null);
  const key = text ? `${size}:${text}` : null;
  useEffect(() => {
    if (!text || !key) return;
    let alive = true;
    import("qrcode").then((QR) =>
      QR.toDataURL(text, { margin: 1, width: size, color: { dark: "#000000", light: "#ffffff" } }).then((url) => alive && setQr({ key, url })),
    );
    return () => {
      alive = false;
    };
  }, [text, size, key]);
  return qr && qr.key === key ? qr.url : null;
}
