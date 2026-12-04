"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { type Category, type CategoryGroup, type CategorySummary, GROUP_LABELS, type TriviaQuestion } from "@/content/types";
import type { Difficulty } from "@/engine/types";
import { ConfirmModal, Toast, useConfirm, useToast } from "../host/ui";

const PW_KEY = "floor:admin";

class AdminError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function admin<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const pw = sessionStorage.getItem(PW_KEY);
  if (pw) headers.set("x-admin-password", pw);
  if (init.body && !(init.body instanceof FormData)) headers.set("Content-Type", "application/json");
  const res = await fetch(url, { ...init, headers, cache: "no-store" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new AdminError(res.status, (data as { error?: string }).error ?? `Request failed (${res.status})`);
  return data as T;
}

const toast = (m: string) => useToast.getState().show(m);
const fail = (err: unknown) => toast(err instanceof Error ? err.message : "Something went wrong.");

async function resize(file: File, max: number, type = "image/jpeg", quality = 0.85): Promise<{ blob: Blob; width: number; height: number }> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, type, quality));
  if (!blob) throw new Error("Could not process that image.");
  return { blob, width: c.width, height: c.height };
}

export function AdminApp() {
  const [gate, setGate] = useState<"checking" | "password" | "blocked" | "ok">("checking");
  const [blockedMsg, setBlockedMsg] = useState("");
  const [pw, setPw] = useState("");

  const check = useCallback(
    () =>
      admin("/api/admin/check").then(
        () => {
          setGate("ok");
          return true;
        },
        (err) => {
          if (err instanceof AdminError && err.status === 401) setGate("password");
          else {
            setBlockedMsg(err instanceof Error ? err.message : "Unavailable");
            setGate("blocked");
          }
          return false;
        },
      ),
    [],
  );
  useEffect(() => {
    void check();
  }, [check]);

  return (
    <div className="min-h-dvh">
      <header className="border-b border-ink">
        <div className="mx-auto flex max-w-[1100px] items-center gap-4 px-[14px] py-3">
          <Link href="/" className="text-[1.1rem] font-extrabold uppercase">
            The Floor
          </Link>
          <span className="helper flex-1">Question library</span>
          <Link href="/credits" className="btn-link helper">
            Credits
          </Link>
        </div>
      </header>
      {gate === "checking" && <p className="helper p-6">Loading…</p>}
      {gate === "blocked" && <p className="notice m-6">{blockedMsg}</p>}
      {gate === "password" && (
        <form
          className="mx-auto mt-16 flex max-w-[420px] flex-col gap-3 px-[14px]"
          onSubmit={(e) => {
            e.preventDefault();
            sessionStorage.setItem(PW_KEY, pw);
            void check().then((ok) => !ok && toast("Wrong password."));
          }}
        >
          <label>
            <span className="label">Admin password</span>
            <input className="input" type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus />
          </label>
          <button className="btn btn-primary btn-lg">Open library</button>
        </form>
      )}
      {gate === "ok" && <Library />}
      <Toast />
      <ConfirmModal />
    </div>
  );
}

function Library() {
  const [cats, setCats] = useState<CategorySummary[] | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const load = useCallback(
    () =>
      admin<{ categories: CategorySummary[] }>("/api/admin/categories").then((r) => {
        setCats(r.categories);
        setSel((s) => s ?? r.categories[0]?.id ?? null);
      }, fail),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const groups = useMemo(() => [...new Set((cats ?? []).map((c) => c.group))], [cats]);
  const current = cats?.find((c) => c.id === sel) ?? null;

  return (
    <div className="mx-auto grid max-w-[1100px] gap-6 px-[14px] py-5 md:grid-cols-[280px_1fr]">
      <aside className="flex flex-col">
        <button className="btn mb-3" onClick={() => setCreating(true)}>
          New category
        </button>
        {creating && <NewCategory onDone={(id) => (setCreating(false), id && (setSel(id), void load()))} />}
        {cats === null && <p className="helper">Loading…</p>}
        {groups.map((g) => (
          <div key={g} className="mb-3">
            <div className="section-label py-1">{GROUP_LABELS[g]}</div>
            {cats!
              .filter((c) => c.group === g)
              .map((c) => (
                <button
                  key={c.id}
                  onClick={() => setSel(c.id)}
                  className={`flex w-full items-center justify-between border-t border-ink px-2 py-2 text-left ${sel === c.id ? "bg-ink text-paper" : ""} ${c.enabled ? "" : "opacity-50"}`}
                >
                  <span className="font-semibold">{c.name}</span>
                  <span className="text-[0.8rem]">
                    {c.playable}/{c.total}
                  </span>
                </button>
              ))}
          </div>
        ))}
      </aside>
      <section>{current ? <CategoryEditor key={current.id} category={current} onChange={load} onDeleted={() => (setSel(null), void load())} /> : <p className="helper">Choose a category.</p>}</section>
    </div>
  );
}

function NewCategory({ onDone }: { onDone: (id: string | null) => void }) {
  const [name, setName] = useState("");
  const [group, setGroup] = useState<CategoryGroup>("custom");
  return (
    <form
      className="notice mb-3 flex flex-col gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          const r = await admin<{ category: Category }>("/api/admin/categories", { method: "POST", body: JSON.stringify({ name, group }) });
          onDone(r.category.id);
        } catch (err) {
          fail(err);
        }
      }}
    >
      <input className="input input-sm" placeholder="Category name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      <select className="input input-sm" value={group} onChange={(e) => setGroup(e.target.value as CategoryGroup)}>
        {Object.entries(GROUP_LABELS).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
      <div className="flex gap-2">
        <button type="button" className="btn flex-1" onClick={() => onDone(null)}>
          Cancel
        </button>
        <button className="btn btn-primary flex-1" disabled={!name.trim()}>
          Create
        </button>
      </div>
    </form>
  );
}

type Filter = "all" | "review" | "disabled";

function CategoryEditor({ category, onChange, onDeleted }: { category: CategorySummary; onChange: () => void; onDeleted: () => void }) {
  const [qs, setQs] = useState<TriviaQuestion[] | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [editing, setEditing] = useState<TriviaQuestion | "new" | null>(null);
  const [preview, setPreview] = useState<TriviaQuestion | null>(null);

  const load = useCallback(
    () =>
      admin<{ questions: TriviaQuestion[] }>(`/api/admin/questions?category=${encodeURIComponent(category.id)}`).then(
        (r) => setQs(r.questions.sort((a, b) => a.sortOrder - b.sortOrder)),
        fail,
      ),
    [category.id],
  );
  useEffect(() => {
    void load();
  }, [load]);

  async function patchCategory(patch: Partial<Category>) {
    try {
      await admin(`/api/admin/categories/${category.id}`, { method: "PUT", body: JSON.stringify(patch) });
      onChange();
    } catch (err) {
      fail(err);
    }
  }

  async function saveMany(list: TriviaQuestion[]) {
    try {
      await admin("/api/admin/questions", { method: "POST", body: JSON.stringify({ questions: list }) });
      await load();
      onChange();
    } catch (err) {
      fail(err);
    }
  }

  async function move(i: number, dir: -1 | 1) {
    if (!qs) return;
    const list = [...qs];
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    await saveMany(list.map((q, k) => ({ ...q, sortOrder: k })));
  }

  async function shuffleOrder() {
    if (!qs) return;
    const list = [...qs];
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    await saveMany(list.map((q, k) => ({ ...q, sortOrder: k })));
  }

  async function remove(q: TriviaQuestion) {
    if (!(await useConfirm.getState().ask({ title: `Delete "${q.answer}"?`, body: "The image is removed from this category.", confirm: "Delete question" }))) return;
    try {
      await admin(`/api/admin/questions/${encodeURIComponent(q.id)}`, { method: "DELETE" });
      await load();
      onChange();
    } catch (err) {
      fail(err);
    }
  }

  const shown = (qs ?? []).filter((q) => (filter === "review" ? !q.verified : filter === "disabled" ? q.disabled : true));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex-1">
          <span className="section-label">{GROUP_LABELS[category.group]}</span>
          <input className="input mt-1 text-[1.4rem] font-bold" defaultValue={category.name} onBlur={(e) => e.target.value.trim() && e.target.value !== category.name && patchCategory({ name: e.target.value.trim() })} />
        </div>
        <label className="flex h-[52px] items-center gap-2">
          <input type="checkbox" checked={category.enabled} onChange={(e) => patchCategory({ enabled: e.target.checked })} />
          In play
        </label>
      </div>
      <p className="helper">
        {category.playable} playable of {category.total} · {category.byDifficulty.easy} easy, {category.byDifficulty.medium} medium, {category.byDifficulty.hard} hard
        {category.playable < 6 && " · needs at least 6 to be playable"}
      </p>

      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary" onClick={() => setEditing("new")}>
          Add question
        </button>
        <button className="btn" onClick={shuffleOrder}>
          Shuffle order
        </button>
        <select className="input input-sm w-auto" value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
          <option value="all">All questions</option>
          <option value="review">Needs license review</option>
          <option value="disabled">Disabled</option>
        </select>
        <span className="flex-1" />
        <button
          className="btn btn-strike"
          onClick={async () => {
            if (!(await useConfirm.getState().ask({ title: `Delete ${category.name}?`, body: `All ${category.total} questions in it are deleted too.`, confirm: "Delete category" }))) return;
            try {
              await admin(`/api/admin/categories/${category.id}`, { method: "DELETE" });
              onDeleted();
            } catch (err) {
              fail(err);
            }
          }}
        >
          Delete category
        </button>
      </div>

      {qs === null && <p className="helper">Loading…</p>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {shown.map((q) => {
          const i = qs!.indexOf(q);
          return (
            <div key={q.id} className={`flex flex-col border border-ink ${q.disabled ? "opacity-45" : ""}`}>
              <button className="aspect-[4/3] w-full overflow-hidden bg-soft" onClick={() => setPreview(q)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={q.thumbUrl ?? q.imageUrl} alt={q.answer} loading="lazy" className="h-full w-full object-cover" />
              </button>
              <div className="flex flex-1 flex-col gap-1 p-2">
                <div className="leading-tight font-bold">{q.answer}</div>
                {q.alternates.length > 0 && <div className="text-[0.8rem] text-dim">{q.alternates.join(", ")}</div>}
                <div className="text-[0.75rem] text-dim">
                  {q.difficulty} · {q.license}
                  {!q.verified && <span className="text-strike"> · review</span>}
                </div>
                <div className="mt-auto flex gap-1 pt-1">
                  <button className="btn input-sm h-9 flex-1 px-1 text-[0.8rem]" onClick={() => setEditing(q)}>
                    Edit
                  </button>
                  <button className="btn h-9 w-9 p-0" onClick={() => move(i, -1)} aria-label="Earlier">
                    ↑
                  </button>
                  <button className="btn h-9 w-9 p-0" onClick={() => move(i, 1)} aria-label="Later">
                    ↓
                  </button>
                  <button className="btn h-9 w-9 p-0 text-strike" onClick={() => remove(q)} aria-label="Delete">
                    ×
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {editing && (
        <QuestionEditor
          category={category}
          question={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void load();
            onChange();
          }}
        />
      )}
      {preview && <TvPreview q={preview} onClose={() => setPreview(null)} />}
    </div>
  );
}

function TvPreview({ q, onClose }: { q: TriviaQuestion; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-paper p-6" onClick={onClose}>
      <div className="flex aspect-video w-full max-w-[1000px] items-center justify-center border-[3px] border-ink bg-paper p-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={q.imageUrl} alt="" className="max-h-full max-w-full object-contain" />
      </div>
      <div className="text-center">
        <div className="text-[1.6rem] font-extrabold uppercase">{q.answer}</div>
        <div className="helper">
          {q.creator} · {q.license}
          {q.sourceUrl && (
            <>
              {" · "}
              <a className="btn-link" href={q.sourceUrl} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
                source
              </a>
            </>
          )}
        </div>
        <div className="helper mt-2">Tap anywhere to close.</div>
      </div>
    </div>
  );
}

function QuestionEditor({ category, question, onClose, onSaved }: { category: Category; question: TriviaQuestion | null; onClose: () => void; onSaved: () => void }) {
  const [answer, setAnswer] = useState(question?.answer ?? "");
  const [alts, setAlts] = useState(question?.alternates.join(", ") ?? "");
  const [difficulty, setDifficulty] = useState<Difficulty>(question?.difficulty ?? "easy");
  const [image, setImage] = useState<{ imageUrl: string; thumbUrl: string; width: number; height: number } | null>(
    question ? { imageUrl: question.imageUrl, thumbUrl: question.thumbUrl ?? question.imageUrl, width: question.width ?? 0, height: question.height ?? 0 } : null,
  );
  const [creator, setCreator] = useState(question?.creator ?? "Uploaded by host");
  const [license, setLicense] = useState(question?.license ?? "Own photo");
  const [licenseUrl, setLicenseUrl] = useState(question?.licenseUrl ?? "");
  const [sourceUrl, setSourceUrl] = useState(question?.sourceUrl ?? "");
  const [verified, setVerified] = useState(question?.verified ?? true);
  const [disabled, setDisabled] = useState(question?.disabled ?? false);
  const [busy, setBusy] = useState(false);

  async function upload(file: File) {
    setBusy(true);
    try {
      const full = await resize(file, 1280);
      if (Math.max(full.width, full.height) < 400) toast("That image is small. It may look blurry on a TV.");
      const thumb = await resize(file, 360, "image/jpeg", 0.78);
      const form = new FormData();
      form.set("categoryId", category.id);
      form.set("image", full.blob, "image.jpg");
      form.set("thumb", thumb.blob, "thumb.jpg");
      const r = await admin<{ imageUrl: string; thumbUrl: string }>("/api/admin/upload", { method: "POST", body: form });
      setImage({ ...r, width: full.width, height: full.height });
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!image) return toast("Add an image.");
    if (!answer.trim()) return toast("Enter the correct answer.");
    setBusy(true);
    const payload: Partial<TriviaQuestion> = {
      ...(question ?? {}),
      categoryId: category.id,
      answer: answer.trim(),
      alternates: alts.split(",").map((s) => s.trim()).filter(Boolean),
      difficulty,
      imageUrl: image.imageUrl,
      thumbUrl: image.thumbUrl,
      width: image.width || null,
      height: image.height || null,
      creator,
      license,
      licenseUrl,
      sourceUrl,
      verified,
      disabled,
    };
    try {
      if (question) await admin(`/api/admin/questions/${encodeURIComponent(question.id)}`, { method: "PUT", body: JSON.stringify(payload) });
      else await admin("/api/admin/questions", { method: "POST", body: JSON.stringify(payload) });
      onSaved();
    } catch (err) {
      fail(err);
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-paper">
      <div className="mx-auto flex max-w-[640px] flex-col gap-3 px-[14px] py-5">
        <div className="flex items-center justify-between">
          <h2 className="text-[1.25rem] font-bold">{question ? "Edit question" : `New question · ${category.name}`}</h2>
          <button className="btn" onClick={onClose}>
            Close
          </button>
        </div>
        <label className="flex aspect-video w-full cursor-pointer items-center justify-center border-[3px] border-ink bg-paper">
          {image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={image.imageUrl} alt="" className="max-h-full max-w-full object-contain" />
          ) : (
            <span className="helper">{busy ? "Uploading…" : "Choose an image"}</span>
          )}
          <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
        </label>
        <p className="helper">One clear subject, no text that gives away the answer{category.allowsText ? " (logos and flags are fine)" : ""}. Only use images you have the right to use.</p>
        <label>
          <span className="label">Correct answer</span>
          <input className="input" value={answer} onChange={(e) => setAnswer(e.target.value)} />
        </label>
        <label>
          <span className="label">Also accept (comma separated)</span>
          <input className="input" value={alts} onChange={(e) => setAlts(e.target.value)} placeholder="Nicknames, other spellings" />
        </label>
        <label>
          <span className="label">Difficulty</span>
          <select className="input" value={difficulty} onChange={(e) => setDifficulty(e.target.value as Difficulty)}>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </select>
        </label>
        <details>
          <summary>License and credit</summary>
          <div className="mt-2 flex flex-col gap-2">
            <input className="input input-sm" value={creator} onChange={(e) => setCreator(e.target.value)} placeholder="Creator" />
            <input className="input input-sm" value={license} onChange={(e) => setLicense(e.target.value)} placeholder="License" />
            <input className="input input-sm" value={licenseUrl} onChange={(e) => setLicenseUrl(e.target.value)} placeholder="License URL" />
            <input className="input input-sm" value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="Source page URL" />
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={verified} onChange={(e) => setVerified(e.target.checked)} /> License reviewed
            </label>
          </div>
        </details>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={disabled} onChange={(e) => setDisabled(e.target.checked)} /> Disabled (kept, never shown)
        </label>
        <button className="btn btn-primary btn-lg" disabled={busy} onClick={save}>
          {question ? "Save question" : "Add question"}
        </button>
      </div>
    </div>
  );
}
