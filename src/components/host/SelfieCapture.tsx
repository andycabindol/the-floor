"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, sendCommand } from "@/client/api";
import {
  type Box,
  type Crop,
  centerCrop,
  cropForFace,
  detectFaces,
  encodeAvatar,
  headOnly,
  fileToCanvas,
  loadModels,
  removeBackground,
  renderCrop,
  videoToCanvas,
} from "@/client/face";
import { useSession } from "@/client/session-store";
import type { Player } from "@/engine/types";
import { haptic, useToast } from "./ui";

type Step = "name" | "camera" | "processing" | "review" | "saving";

export function SelfieCapture({ sessionId, player, onDone }: { sessionId: string; player?: Player | null; onDone: () => void }) {
  const [step, setStep] = useState<Step>(player ? "camera" : "name");
  const [name, setName] = useState(player?.name ?? "");
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [liveError, setLiveError] = useState<string | null>(null);
  const [photo, setPhoto] = useState<HTMLCanvasElement | null>(null);
  const [cutout, setCutout] = useState<HTMLCanvasElement | null>(null);
  const [useCutout, setUseCutout] = useState(true);
  const [faces, setFaces] = useState<Box[] | null>(null);
  const [focus, setFocus] = useState<Box | null>(null);
  const [crop, setCrop] = useState<Crop | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const fileUser = useRef<HTMLInputElement>(null);
  const fileRear = useRef<HTMLInputElement>(null);
  const fileAny = useRef<HTMLInputElement>(null);
  const canLive = typeof window !== "undefined" && window.isSecureContext && !!navigator.mediaDevices?.getUserMedia;

  /** Opens the native front camera (needed on HTTP LAN, where getUserMedia is blocked). Must run in a user gesture. */
  const openFrontCamera = useCallback(() => {
    fileUser.current?.click();
  }, []);

  useEffect(() => {
    void loadModels();
  }, []);

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => {
    if (step !== "camera" || !canLive) return;
    let cancelled = false;
    setLiveError(null);
    navigator.mediaDevices
      .getUserMedia({
        video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 1280 } },
        audio: false,
      })
      .then((stream) => {
        if (cancelled) return stream.getTracks().forEach((t) => t.stop());
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      })
      .catch(() => setLiveError("Camera unavailable. Use the photo button instead."));
    return () => {
      cancelled = true;
      stopStream();
    };
  }, [step, facing, canLive, stopStream]);

  useEffect(() => stopStream, [stopStream]);

  async function process(c: HTMLCanvasElement) {
    stopStream();
    setStep("processing");
    setPhoto(c);
    const found = await detectFaces(c);
    setFaces(found);
    const primary = found?.[0] ?? null;
    if (found === null) setMessage("Face detection is unavailable on this device. Drag and zoom to frame the face.");
    else if (!found.length) setMessage("No face found. Retake, or drag and zoom to frame it.");
    else if (found.length > 1) setMessage(`${found.length} faces found. Tap a face to choose who this is.`);
    else setMessage(null);
    setFocus(primary);
    setCrop(primary ? cropForFace(primary) : centerCrop(c));
    const cut = await removeBackground(c, primary);
    setCutout(cut);
    setUseCutout(!!cut);
    setStep("review");
  }

  function shoot() {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    haptic(20);
    void process(videoToCanvas(v));
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    try {
      void process(await fileToCanvas(f));
    } catch {
      useToast.getState().show("Could not read that photo.");
    }
  }

  // Without background removal the avatar is still a head, never a whole photo.
  const plain = useMemo(() => (photo ? headOnly(photo, focus) : null), [photo, focus]);

  // Draw the live preview of the crop.
  useEffect(() => {
    const c = previewRef.current;
    if (!c || !photo || !crop) return;
    const src = useCutout && cutout ? cutout : plain ?? photo;
    const out = renderCrop(src, crop, c.width);
    const ctx = c.getContext("2d")!;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = "#eee";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(out, 0, 0);
  }, [photo, plain, cutout, crop, useCutout, step]);

  // Drag to pan.
  const drag = useRef<{ x: number; y: number; crop: Crop } | null>(null);
  function onPointerDown(e: React.PointerEvent) {
    if (!crop) return;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, crop };
  }
  function onPointerMove(e: React.PointerEvent) {
    const d = drag.current;
    const el = previewRef.current;
    if (!d || !el) return;
    const k = d.crop.size / el.getBoundingClientRect().width;
    setCrop({ ...d.crop, cx: d.crop.cx - (e.clientX - d.x) * k, cy: d.crop.cy - (e.clientY - d.y) * k });
  }

  async function save() {
    if (!photo || !crop) return;
    setStep("saving");
    try {
      const src = useCutout && cutout ? cutout : plain ?? photo;
      const { full, thumb } = await encodeAvatar(src, crop);
      const form = new FormData();
      form.set("full", full, "avatar");
      form.set("thumb", thumb, "thumb");
      const urls = await api<{ avatarUrl: string; thumbUrl: string }>(`/api/sessions/${sessionId}/avatar`, { method: "POST", body: form, sessionId });
      await submit(urls.avatarUrl, urls.thumbUrl);
    } catch (err) {
      useToast.getState().show(err instanceof Error ? err.message : "Could not save the photo.");
      setStep("review");
    }
  }

  async function submit(avatarUrl: string | null, thumbUrl: string | null) {
    const res = player
      ? await sendCommand(sessionId, { type: "updatePlayer", playerId: player.id, avatarUrl, thumbUrl })
      : await sendCommand(sessionId, { type: "addPlayer", player: { name, avatarUrl, thumbUrl } });
    useSession.getState().apply(res.state);
    haptic(30);
    onDone();
  }

  const files = (
    <>
      <input ref={fileUser} type="file" accept="image/*" capture="user" className="hidden" onChange={onFile} />
      <input ref={fileRear} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFile} />
      <input ref={fileAny} type="file" accept="image/*" className="hidden" onChange={onFile} />
    </>
  );

  if (step === "name") {
    return (
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          // Live preview needs a secure context (HTTPS / localhost). On plain HTTP LAN,
          // open the native front camera immediately from this tap.
          if (canLive) setStep("camera");
          else openFrontCamera();
        }}
      >
        {files}
        <label>
          <span className="label">Player name</span>
          <input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={24} placeholder="Lola Nena" autoComplete="off" />
        </label>
        <button className="btn btn-primary btn-lg" type="submit" disabled={!name.trim()}>
          Take photo
        </button>
        <button
          type="button"
          className="btn"
          disabled={!name.trim()}
          onClick={async () => {
            setStep("saving");
            try {
              await submit(null, null);
            } catch (err) {
              useToast.getState().show(err instanceof Error ? err.message : "Could not add player.");
              setStep("name");
            }
          }}
        >
          Add without a photo
        </button>
        {!canLive && (
          <p className="helper">Take photo opens the front camera. For a live in-app preview, run the app over HTTPS (`npm run dev:https`).</p>
        )}
      </form>
    );
  }

  if (step === "camera") {
    return (
      <div className="flex flex-col gap-3">
        {files}
        <p className="helper">{player ? `New photo for ${player.name}.` : `Photo for ${name}.`} Fill the circle with their face.</p>
        {canLive && !liveError ? (
          <>
            <div className="relative aspect-square w-full overflow-hidden border border-ink bg-black">
              <video ref={videoRef} playsInline muted autoPlay className="h-full w-full object-cover" style={{ transform: facing === "user" ? "scaleX(-1)" : undefined }} />
              <div className="pointer-events-none absolute inset-[10%] rounded-full border-2 border-white" style={{ boxShadow: "0 0 0 999px rgba(0,0,0,0.35)" }} />
            </div>
            <div className="flex gap-[10px]">
              <button className="btn flex-1" onClick={() => setFacing((f) => (f === "user" ? "environment" : "user"))}>
                {facing === "user" ? "Rear camera" : "Front camera"}
              </button>
              <button className="btn flex-1" onClick={() => fileAny.current?.click()}>
                Upload photo
              </button>
            </div>
            <button className="btn btn-primary btn-lg" onClick={shoot}>
              Take photo
            </button>
          </>
        ) : (
          <>
            {liveError && <p className="notice">{liveError}</p>}
            {!canLive && <p className="helper">Live preview needs HTTPS. Opening the front camera.</p>}
            <button className="btn btn-primary btn-lg" onClick={openFrontCamera}>
              Open front camera
            </button>
            <button className="btn btn-lg" onClick={() => fileRear.current?.click()}>
              Open rear camera
            </button>
            <button className="btn" onClick={() => fileAny.current?.click()}>
              Choose from library
            </button>
          </>
        )}
      </div>
    );
  }

  if (step === "processing" || step === "saving") {
    return (
      <div className="flex flex-col items-center gap-3 py-16">
        <div className="text-[1.25rem] font-bold">{step === "processing" ? "Finding the face…" : "Saving…"}</div>
        <p className="helper">This takes a moment.</p>
      </div>
    );
  }

  const minSize = photo ? Math.min(photo.width, photo.height) * 0.15 : 50;
  const maxSize = photo ? Math.max(photo.width, photo.height) * 1.2 : 1000;

  return (
    <div className="flex flex-col gap-3">
      {files}
      {message && <p className="notice">{message}</p>}
      {faces && faces.length > 1 && photo && (
        <div className="relative w-full border border-ink">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo.toDataURL("image/jpeg", 0.6)} alt="" className="block w-full" />
          {faces.map((f, i) => (
            <button
              key={i}
              className="absolute border-2 border-white"
              style={{ left: `${(f.x / photo.width) * 100}%`, top: `${(f.y / photo.height) * 100}%`, width: `${(f.w / photo.width) * 100}%`, height: `${(f.h / photo.height) * 100}%`, outline: "2px solid #000" }}
              onClick={async () => {
                setFocus(f);
                setCrop(cropForFace(f));
                setCutout(await removeBackground(photo, f));
              }}
              aria-label={`Face ${i + 1}`}
            />
          ))}
        </div>
      )}
      <div className="flex justify-center py-2">
        <canvas
          ref={previewRef}
          width={480}
          height={480}
          className="h-[240px] w-[240px] touch-none rounded-full border-2 border-ink"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
        />
      </div>
      <p className="helper text-center">Drag to move. Use the slider to zoom.</p>
      <label className="flex items-center gap-3">
        <span className="label m-0 w-14">Zoom</span>
        <input
          type="range"
          className="flex-1"
          min={0}
          max={100}
          value={crop ? Math.round((1 - (crop.size - minSize) / (maxSize - minSize)) * 100) : 50}
          onChange={(e) => crop && setCrop({ ...crop, size: maxSize - (Number(e.target.value) / 100) * (maxSize - minSize) })}
        />
      </label>
      <label className="flex items-center gap-3">
        <input type="checkbox" checked={useCutout && !!cutout} disabled={!cutout} onChange={(e) => setUseCutout(e.target.checked)} />
        <span>{cutout ? "Remove background" : "Background removal is not available on this device (head is cropped to an oval)"}</span>
      </label>
      <div className="flex gap-[10px]">
        <button
          className="btn btn-lg flex-1"
          onClick={() => {
            if (canLive) setStep("camera");
            else openFrontCamera();
          }}
        >
          Retake
        </button>
        <button className="btn btn-primary btn-lg flex-1" onClick={save}>
          {player ? "Save photo" : `Add ${name}`}
        </button>
      </div>
    </div>
  );
}
