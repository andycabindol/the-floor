import { type Browser, type Page, devices, expect, test } from "@playwright/test";

async function openPhone(browser: Browser, url: string): Promise<Page> {
  const ctx = await browser.newContext({ ...devices["Pixel 7"], baseURL: test.info().project.use.baseURL });
  const page = await ctx.newPage();
  await page.goto(url);
  return page;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function addPlayer(phone: Page, name: string) {
  await phone.getByRole("button", { name: "Add player" }).click();
  await phone.getByLabel("Player name").fill(name);
  await phone.getByRole("button", { name: "Add without a photo" }).click();
  await expect(phone.getByRole("button", { name, exact: true })).toBeVisible();
}

/** From the floor: spin, accept the challenger, pick the first neighbor, watch the TV pick a random category, count down. */
async function startDuel(phone: Page) {
  await phone.getByRole("button", { name: "Spin the randomizer" }).click();
  await phone.getByRole("button", { name: "Reveal now" }).click();
  await phone.getByRole("button", { name: "Choose opponent" }).click();
  await expect(phone.getByText("Only players sharing an edge can be challenged.")).toBeVisible();
  await phone.getByRole("button").filter({ hasText: /\d+ tiles?/ }).first().click();
  await phone.getByRole("button", { name: /^Challenge / }).click();
  // The host sees the category up next, can reroll it, then reveals it on the TV.
  const proposed = phone.getByTestId("proposed-category");
  await expect(proposed).toBeVisible();
  await expect(phone.getByText("Numbers show images not yet used")).toHaveCount(0);
  const first = (await proposed.innerText()).trim();
  await phone.getByRole("button", { name: "Pick another at random" }).click();
  await expect(proposed).not.toHaveText(first);
  await phone.getByRole("button", { name: "Reveal on TV" }).click();
  await expect(phone.getByRole("button", { name: "Start countdown" })).toBeEnabled({ timeout: 15_000 });
  await phone.getByRole("button", { name: "Start countdown" }).click();
  await expect(phone.getByRole("button", { name: "Correct" })).toBeEnabled({ timeout: 10_000 });
}

test("a family game from TV pairing to champion, driven only from the phone", async ({ page: tv, browser }) => {
  await tv.setViewportSize({ width: 1280, height: 720 });

  // 1. The TV creates the game and shows a pairing QR.
  await tv.goto("/");
  await tv.getByRole("button", { name: "Use this screen as the TV" }).click();
  await tv.waitForURL(/\/display\/[A-Z0-9]+$/);
  const sessionId = tv.url().split("/").pop()!;
  await expect(tv.getByText("Waiting for players")).toBeVisible();
  const pairCode = await tv.evaluate((id) => localStorage.getItem(`floor:pair:${id}`), sessionId);
  expect(pairCode).toBeTruthy();

  // 2. A phone without the pairing code is not a host.
  const stranger = await openPhone(browser, `/host/${sessionId}`);
  await expect(stranger.getByRole("button", { name: "Add player" })).toHaveCount(0);
  await stranger.context().close();

  // 3. The phone scans the QR and becomes the host.
  const phone = await openPhone(browser, `/host/${sessionId}?pair=${pairCode}`);
  await expect(phone.getByRole("button", { name: "Add player" })).toBeVisible();

  // 4. Register players; each appears on the TV right away.
  for (const name of ["Lola", "Tito", "Ate"]) {
    await addPlayer(phone, name);
    await expect(tv.getByText(name, { exact: true })).toBeVisible();
  }

  // 5. Setup: shorter clocks keep the test quick.
  await phone.getByRole("button", { name: "Set up game" }).click();
  await expect(phone.getByText("Game setup")).toBeVisible();
  for (let i = 0; i < 2; i++) await phone.getByRole("button", { name: "Less starting time" }).click();
  await expect(phone.getByLabel("starting time", { exact: true })).toHaveText("10 s");
  await phone.getByRole("button", { name: "Start game" }).click();

  // 6. Intro then the floor.
  await phone.getByRole("button", { name: "Skip intro" }).click();
  await expect(tv.getByText("remaining")).toBeVisible();

  // 7. First duel.
  await startDuel(phone);
  const answer = (await phone.getByTestId("answer").innerText()).trim();
  expect(answer.length).toBeGreaterThan(1);

  // 8. The TV shows the image but never the answer.
  await expect(tv.locator("img[src*='/library/'], img[src*='/api/files/']").first()).toBeVisible();
  expect(await tv.locator("body").innerText()).not.toMatch(new RegExp(`\\b${escape(answer)}\\b`, "i"));

  // 9. The host has no Wrong button, and clocks show whole seconds only.
  const turn = phone.getByText(/'s turn/);
  const before = await turn.innerText();
  await expect(phone.getByRole("button", { name: "Wrong" })).toHaveCount(0);
  await expect(tv.getByText(/^\d+\.\d$/)).toHaveCount(0);

  // 10. Correct passes the turn and shows a new image.
  await phone.getByRole("button", { name: "Correct" }).click();
  await expect(turn).not.toHaveText(before);

  // 11. Pass keeps the turn, docks the clock at once, and the TV shows a red "-1" falling off it.
  const afterCorrect = (await turn.innerText()).split("'s")[0];
  await expect(phone.getByRole("button", { name: /^Pass/ })).toBeEnabled();
  await phone.getByRole("button", { name: /^Pass/ }).click();
  await expect(tv.getByTestId("penalty")).toHaveText("−1");
  await expect(phone.getByRole("button", { name: "Correct" })).toBeEnabled();
  expect((await turn.innerText()).split("'s")[0]).toBe(afterCorrect);

  // 12. Reloading the TV mid-duel recovers the duel.
  await tv.reload();
  await expect(tv.getByText("Duel 1", { exact: true })).toBeVisible();

  // 13. The clock runs out; the TV announces the winner and territory moves.
  await expect(tv.getByText(/ wins$/i)).toBeVisible({ timeout: 20_000 });

  // 14. Winner decides to return to the floor.
  await phone.getByRole("button", { name: "Return to the floor" }).click({ timeout: 20_000 });
  await expect(tv.getByText("remaining")).toBeVisible();
  await expect(tv.getByText(/^2$/).first()).toBeVisible();

  // 15. Pause and resume from the safety menu.
  await phone.getByRole("button", { name: "Host controls" }).click();
  await phone.getByRole("button", { name: "Pause game" }).click();
  await expect(tv.getByText("Paused", { exact: true })).toBeVisible();
  await phone.getByRole("button", { name: "Resume", exact: true }).click();
  await expect(tv.getByText("Paused", { exact: true })).toHaveCount(0);

  // 16. Final duel.
  await startDuel(phone);

  // 17. Endgame: the champion is crowned on the TV.
  await expect(tv.getByText("The Floor Champion")).toBeVisible({ timeout: 40_000 });
  await expect(phone.getByRole("button", { name: "Play again with same players" })).toBeVisible();

  // 18. Final standings.
  await phone.getByRole("button", { name: "Show final standings" }).click();
  await expect(tv.getByText("Final standings")).toBeVisible();

  // 19. Play again keeps everyone.
  await phone.getByRole("button", { name: "Play again with same players" }).click();
  await expect(phone.getByText("Game setup")).toBeVisible();
  await expect(phone.getByText("3 players", { exact: false })).toBeVisible();

  // 20. The host can still undo safely from setup.
  await phone.getByRole("button", { name: "Host controls" }).click();
  await expect(phone.getByRole("button", { name: "Undo last action" })).toBeVisible();
});
