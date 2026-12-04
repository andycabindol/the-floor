import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { GROUP_LABELS } from "@/content/types";
import { listCategories, listQuestions } from "@/server/content";

export const metadata: Metadata = { title: "Image credits · The Floor" };

export default async function CreditsPage() {
  await connection();
  const [categories, questions] = await Promise.all([listCategories(), listQuestions()]);
  const credited = questions.filter((q) => !q.disabled && q.sourceUrl);
  return (
    <main className="mx-auto flex max-w-[860px] flex-col gap-6 px-[14px] py-10">
      <header className="flex flex-col gap-2">
        <Link href="/" className="helper btn-link">
          The Floor
        </Link>
        <h1 className="text-[2.4rem] leading-none font-extrabold uppercase">Image credits</h1>
        <p className="helper">
          Trivia images come from Wikimedia Commons under free licenses, or were uploaded by the host. Each entry lists its creator, license, and source. Sections are collapsed to keep the answers hidden.
        </p>
        <p className="helper">Sound effects and music are synthesized in the browser. The Floor branding here is original and not affiliated with any broadcaster.</p>
      </header>
      {categories.map((c) => {
        const list = credited.filter((q) => q.categoryId === c.id);
        if (!list.length) return null;
        return (
          <details key={c.id} className="border-t border-ink pt-2">
            <summary className="text-[1.1rem] font-bold">
              {c.name} <span className="helper font-normal">· {GROUP_LABELS[c.group]} · {list.length} images</span>
            </summary>
            <ul className="mt-2 flex flex-col">
              {list.map((q) => (
                <li key={q.id} className="border-t border-soft py-2 text-[0.9rem]">
                  <span className="font-semibold">{q.answer}</span>
                  {" · "}
                  {q.creator || "Unknown creator"}
                  {" · "}
                  {q.licenseUrl ? (
                    <a className="btn-link" href={q.licenseUrl} target="_blank" rel="noreferrer">
                      {q.license}
                    </a>
                  ) : (
                    q.license
                  )}
                  {" · "}
                  <a className="btn-link" href={q.sourceUrl} target="_blank" rel="noreferrer">
                    source
                  </a>
                </li>
              ))}
            </ul>
          </details>
        );
      })}
      {!credited.length && <p className="helper">No credited images yet.</p>}
    </main>
  );
}
