# THE FLOOR — Add Player + Winning Player screens

A reference for reusing this design language in another game (e.g. a spelling bee).
It covers the **Add Player flow** (phone host + TV lobby) and the **Winning Player screen** (TV champion + final standings).

Source files:

| Screen | File |
| --- | --- |
| TV lobby | `src/components/display/LobbyScene.tsx` |
| Phone lobby list | `src/components/host/LobbyPanel.tsx` |
| Phone add-player / selfie flow | `src/components/host/SelfieCapture.tsx` |
| TV victory + standings | `src/components/display/VictoryScene.tsx` |
| Avatar (floating head) | `src/components/Avatar.tsx` |
| Motion helpers | `src/components/jump.ts` |
| Phone UI primitives | `src/components/host/ui.tsx` |
| Tokens / utility classes / keyframes | `src/app/globals.css` |
| Player colors | `src/engine/colors.ts` |

---

## 1. Design principles

1. **Black on white, nothing else.** UI chrome is pure `#000` on `#fff`. Color only appears as *player identity* (territory colors, confetti, crown jewels).
2. **No radius, no shadows, no gradients on UI.** `* { border-radius: 0 }`. Boxes are 1px (phone) or 3px (TV) solid black borders. The only exceptions are the circular selfie crop and avatar initials fallback.
3. **Faces are the hero.** Players are floating head cutouts (transparent PNG). No frames, rings or cards around avatars.
4. **Type does the layout.** Big uppercase heavy titles, small uppercase tracked labels, tabular numbers.
5. **Stop-motion motion.** Everything moves in a handful of discrete steps (~8 fps), never smooth easing. It feels hand-animated and slightly chaotic.
6. **Two surfaces, one language.** TV = giant, viewport-relative (`vw`/`vh`), no cursor, no interaction. Phone = dense, 44–56px touch targets, hairline rules.

---

## 2. Tokens

### Colors (`:root` in `globals.css`)

| Token | Value | Use |
| --- | --- | --- |
| `--ink` | `#000` | Text, borders, primary button fill |
| `--bg` / `paper` | `#fff` | Backgrounds |
| `--dim` | `#666` | Labels, helper text, secondary info |
| `--soft` | `#eee` | Pressed state, avatar fallback, disabled-primary fill |
| `--disabled` | `#aaa` | Disabled text/border |
| `--strike` | `#e3000f` | Destructive / loss only. **Never used as a player color.** |

### Player colors (`PLAYER_COLORS`)

12 hand-picked, red excluded on purpose (red = strike/loss):

```
#2f6bff blue    #1faa59 green   #ffc400 yellow  #8e4dff purple
#ff8a00 orange  #00b8c4 teal    #ff5fa8 pink    #9bd400 lime
#8b5a2b brown   #1b2a6b navy    #c2189b magenta #5c6b7a slate
```

Every player gets a **unique** color (`nextColor`, `withUniqueColors`). Beyond 12 players, extra hues are generated at three brightness levels and the one farthest from all used colors is picked. Helpers: `colorOf(player)`, `lighten(hex, amt)`, `inkOn(hex)` (black/white for contrast).

### Typography

- Font: **DM Sans Variable** (`@fontsource-variable/dm-sans`), fallback system sans.
- Use `font-variant-numeric: tabular-nums` (`.tabular`) for any number that changes.

| Class | Size | Weight | Case | Notes |
| --- | --- | --- | --- | --- |
| `.tv-hero` | `clamp(3rem, 11vw, 10rem)` | 800 | UPPER | line-height 1, tracking -0.02em |
| `.tv-sub` | `clamp(2rem, 6.5vw, 5.5rem)` | 400 | normal | tracking -0.02em |
| `.tv-label` | `clamp(0.9rem, 1.3vw, 1.4rem)` | 700 | UPPER | tracking 0.12em, `--dim` color |
| `.section-label` (phone) | 0.8rem | 700 | UPPER | tracking 0.06em, `--dim` |
| `.label` (phone) | 0.85rem | 400 | normal | `--dim`, above inputs |
| `.helper` (phone) | 0.85rem | 400 | normal | `--dim` |

### Background

`.tv-floor-lines` — a faint 6vw square grid (`#f2f2f2` 1px lines) centered on the screen. Used behind the lobby and duel/vs screens.

### Phone controls

```css
.btn          /* 44px min, 1px black border, white fill, 600 weight */
.btn-primary  /* black fill, white text */
.btn-strike   /* red text + border (destructive) */
.btn-lg       /* 56px min */
.btn-link     /* underlined text button */
.input        /* 52px tall, 1px border, 18px text (prevents iOS zoom) */
.notice       /* 1px bordered info box */
```

Pressed state: `.btn:active` → `--soft` fill; `.btn-primary:active` → `#333`.

---

## 3. Motion system

### `jump(seconds, fps = 8)` — the core rule

```ts
// src/components/jump.ts
export function stepEase(frames) {
  const n = Math.max(2, Math.round(frames));
  return (t) => Math.min(1, Math.ceil(t * n - 1e-9) / n);
}
export function jump(seconds = 0.4, fps = 8) {
  return { duration: seconds, ease: stepEase(seconds * fps) };
}
```

Use via Motion (`motion/react`): `transition={jump(0.4)}`. Anything that translates, scales, or fades on screen should use it.

### CSS idle animations (all `steps(1, end)`, so they hold poses)

| Class | Effect | Used on |
| --- | --- | --- |
| `.anim-float` | Slow bob + tilt, per-avatar `--dur --delay --tilt --bob` | Lobby avatars |
| `.anim-wiggle` | Quick rotate + 1.03 scale | VS / champion avatar |
| `.anim-hop` | Letter hops (translateY + rotate) | Champion name, staggered `0.11s` per letter |
| `.anim-pulse` | Scale 1 → 1.06 + dim | Emphasis |
| `.anim-glow` / `.anim-glow-wash` | Colored box-shadow pulse | Opponent choices |

`motionVars(seed, kind)` derives the per-avatar CSS variables from the player's `seed`, so avatars never move in lockstep.

All CSS animations are disabled under `prefers-reduced-motion`.

### Entrance / exit patterns

- **New player on TV:** `initial {scale: 0, y: 80, opacity: 0}` → `{scale: 1, y: 0, opacity: 1}` with `jump(0.4)`. Exit: `{scale: 0, opacity: 0}` with `jump(0.3)`.
- **Counter change:** re-key the element, `initial {scale: 1.25}` → `{scale: 1}`.
- **Title:** `initial {opacity: 0, scale: 0.92}` → `{1, 1}` with `jump(1)`.

---

## 4. Avatar

`<Avatar player size="15vh" idle="float" />`

- Source: `thumb ? thumbUrl : avatarUrl` (use `thumb` for small sizes / lists).
- Rendered `object-contain`, no border, with `drop-shadow(0 1px 1px rgba(0,0,0,.28))` so a transparent head cutout lifts off white.
- `inverted` (for use on black) swaps to a white glow drop-shadow and white initials circle.
- **Fallback** (no photo): `#e9e9e9` circle with black bold initials (max 2 letters), font size `size * 0.36`.
- `size` is any CSS length (`48px`, `15vh`).

The photo pipeline (face detect → crop → background removal → `encodeAvatar`) lives in `src/client/face.ts`. It outputs a full image + thumbnail that are uploaded to `/api/sessions/:id/avatar`.

---

## 5. Add Player

Two surfaces: the **phone** (host adds people) and the **TV** (faces appear instantly).

### 5.1 Phone — player list (`LobbyPanel`)

Layout (single column, max width 560px, `gap-5`):

```
PLAYERS                              3 registered      ← .section-label + .helper
─────────────────────────────────────────────────────  ← 1px ink rule (border-t)
 1  (48px head)  Lola Nena                  [▲][▼]
─────────────────────────────────────────────────────
 2  (48px head)  Ben                        [▲][▼]
─────────────────────────────────────────────────────
┌ TV display ──────────────────────────────┐            ← .notice box
│ On the TV or laptop, open host/display/… │
│ Or enter code ABCD                       │
│ [QR 128px]                               │
└──────────────────────────────────────────┘

╔═══════════════════════════════════════════╗           ← BottomBar: fixed, border-t,
║ [ Add player ]      [ Set up game ]       ║              two equal buttons, safe-area padding
╚═══════════════════════════════════════════╝
```

Details:

- Rows: `flex items-center gap-3 border-t border-ink py-[8px]`. Index is `1.1rem` extrabold, name is `1.1rem` semibold, truncated.
- Tap avatar → retake photo. Tap name → edit sheet (rename / retake / remove).
- Reorder with two 44×44 square buttons (up/down) joined with `border-l-0` on the second.
- Empty state: `.helper` text under a top rule: *"Add each person with a quick photo. Faces appear on the TV right away."*
- **Add player** = secondary `.btn-lg`. **Set up game** = `.btn-primary .btn-lg`, disabled until ≥ 2 players.
- Sheets are full-screen white panels: title row (`1.25rem` bold + `Close` button) with a bottom rule, content max-width 560px.
- Destructive actions use `.btn-strike` and open a confirm modal (white 90% scrim, 1px bordered card, Cancel / primary Confirm).

### 5.2 Phone — add flow (`SelfieCapture`)

Steps: `name → camera → processing → review → saving`

1. **Name**
   - Label "Player name", `.input`, autofocus, `maxLength 24`, placeholder example name.
   - `Take photo` (primary, large, disabled until a name is typed).
   - `Add without a photo` (plain `.btn`) → falls back to initials avatar.
2. **Camera**
   - Helper: "Photo for {name}. Fill the circle with their face."
   - Square preview with a **circular cutout guide**: white 2px circle at `inset-[10%]` and a huge `box-shadow: 0 0 0 999px rgba(0,0,0,.35)` to dim outside the circle. Front camera is mirrored.
   - Buttons: `Rear camera` / `Upload photo` (half-width each), then primary `Take photo`.
   - On plain HTTP LAN, `getUserMedia` is blocked, so `Take photo` triggers a hidden `<input type="file" capture="user">` instead (must be inside the tap gesture).
3. **Processing** — centered "Finding the face…" (1.25rem bold) + helper "This takes a moment."
4. **Review**
   - Round crop preview (`240×240`, `border-2 border-ink`, `rounded-full`), draggable to pan, slider to zoom.
   - If multiple faces: tap a face box on the photo to choose.
   - Checkbox "Remove background" (cutout).
   - `Retake` / `Add {name}` as two equal large buttons (second is primary).
5. **Saving** — same centered status text as processing.

### 5.3 TV — lobby (`LobbyScene`)

Full-screen `.tv.tv-floor-lines`. Three layers:

1. **Floating heads** (absolute, positioned in `vw`/`vh`):
   - Each player gets a random, non-overlapping spot, seeded from their `seed` so it is stable. The central title area (`x 14–86`, `y 30–66`) is avoided.
   - Avatar size shrinks with count (`avatarSizeVh`): ≤8 → `15vh`, ≤14 → `12.5vh`, ≤20 → `10.5vh`, else `9vh`.
   - Name below the head: `font-semibold`, no wrap, size `max(1.6, size*0.15)vh`, `mt-[1vh]`.
   - Idle: `.anim-float`. Enter with the pop-in described above.
2. **Center stack** (pointer-events none, centered, `gap-[2.2vh]`):
   - `.tv-hero` title ("The Floor")
   - `.tv-label` status ("Waiting for players")
   - Player count `clamp(1.4rem, 3vw, 3rem)` — "3 players" — pops when it changes.
3. **Corners:**
   - Bottom-left: `Game code` in dim text + the code in bold with `tracking-[0.2em]`.
   - Bottom-right: bordered white card (`border border-ink p-3`) with QR (`12vh` square), "Scan to host" (bold uppercase), host domain in dim.

---

## 6. Winning Player

Driven by `stage === "GAME_OVER"`. Two views: **champion** (default) and **standings** (`gameOverView === "standings"`).

### 6.1 Champion reveal timeline (`VictoryScene`)

1. **Takeover (0 → `takeoverDone`)** — the game board floods with the champion's territory color, tile by tile (`takeoverDone = 500 + (rows+cols)*140 + 900` ms). Board is centered at 90% width / 80% height.
2. **Hand-off** — board fades to 0 and scales to 1.35 (`jump(1.2)`) while the champion layer fades in.
3. **Champion layer** (everything centered on `x: 50%`, focal point at `top: 33vh`):
   - **Sunburst:** a huge (`260vmax`) `repeating-conic-gradient` of the champion's color at 7.5° / 7.5° and `opacity .2`, rotating 360° over 24s with `stepEase(96)`.
   - **Confetti:** 90 rectangles (some wide), colors from black + player palette (doubled), falling `-10vh → 110vh` with drift and rotation, infinite, stepped. Deterministic from `seed`.
   - **Head ring:** 14 copies of the champion's head orbiting at radius `27vh`, each `11vh`; whole ring rotates stepped (9s). Every 3rd head tumbles (720°), every 2nd is mirrored and slightly smaller with a wiggle.
   - **Hero head:** `32vh` square, enters with a stepped overshoot `scale [0.2, 1.3, 0.9, 1.15, 1]`, then idles with a stepped bob/scale pulse and `.anim-wiggle`.
   - **Crown:** SVG (`#ffc400` body, black 6px stroke, jewels in pink / blue / green, white pearls) dropped from `-70vh` onto the head at 0.6s, then rocks between `-14°` and `-4°`.
4. **Text block** (`top: 66vh`, centered column):
   - `tv-label` — "The Floor Champion" (fade up, delay .5s)
   - Name — `.tv-hero` at `clamp(2.4rem, 7vw, 7rem)`, **each letter wrapped in `.anim-hop`** with `animation-delay: i*0.11s` (delay .7s)
   - Stats row (`flex divide-x-2 divide-ink`, delay 1.2s): **Duels won · Tiles · Best streak · Game time**. Each stat = number (`clamp(1.8rem, 4vw, 4.5rem)`, extrabold, tabular) over a `tv-label`, padded `px-[2.5vw]`. Time formatted `m:ss`.

### 6.2 Final standings

White screen, centered column, `px-[6vw] pt-[5vh]`:

- `tv-label` "Final standings"
- Title "The Floor" — extrabold uppercase, `clamp(2rem, 4.5vw, 5rem)`
- List `mt-[3vh]`, grid flows by column: 1 column ≤ 8 players, 2 columns ≤ 20, else 3. Row height `min(8vh, 72vh / rowsPerColumn)`.
- Each row: `border-t-2 border-ink`, items center, gap `1.4vw`:
  - Rank (`w-[3vw]`, extrabold, tabular)
  - Thumb avatar (`rowHeight * 0.78vh`)
  - Name (flex-1, truncate, semibold)
  - Right-aligned `{n} wins` (tabular)
- **First place row is inverted:** black background, white text, `inverted` avatar, extra left padding.
- Rows stagger in: `opacity 0, x -30` → `1, 0` with `delay: i * 0.06`.

Ranking (`rankPlayers`): champion first, then by later elimination, then by wins.

---

## 7. Adapting this for a spelling bee

Keep as-is:

- All tokens, type classes, `.btn`/`.input`, `.tv-floor-lines`, `jump()`, `Avatar`, `SelfieCapture`, the lobby layout, the champion reveal scaffolding, and the standings list.
- Player model needs `name`, `avatarUrl`, `thumbUrl`, `seed`, `color` (unique). Everything else on screen is derived from that.

Swap the content:

| The Floor | Spelling bee equivalent |
| --- | --- |
| Title "The Floor" | Game title in the same `.tv-hero` treatment (e.g. "SPELLING BEE") |
| Lobby label "Waiting for players" | Same, or "Pencils ready" |
| Board takeover animation | Skip it (no grid), or replace with a stepped letter-tile flood in the champion's color. Set `showChampion` true immediately if skipped. |
| "The Floor Champion" | "Spelling Champion" |
| Stats: Duels won / Tiles / Best streak / Game time | Words correct / Rounds survived / Longest word / Game time |
| Standings "N wins" | "N words" or "last round" |
| Eliminated order (`eliminatedAt`) | Round number a player was knocked out |

Spelling-specific ideas that stay in this language:

- Show the winning word letter by letter using the same `.anim-hop` hop-in as the champion name, in `.tv-hero`.
- Letter tiles: square, 3px black border, white fill, uppercase extrabold; correct = champion/player color fill with `inkOn(color)` text; wrong = `--strike` border + text (never fill).
- Keep red exclusively for misses. Player colors never include red.
- Timer/scores use `.tabular`; labels use `.tv-label`.
- Audio is synthesized (Web Audio). Reuse the engine in `src/client/audio.ts` for ticks, correct ding, and victory sting.

---

## 8. Checklist for new screens

- [ ] White page, black ink, `--dim` for secondary text, one accent color per *player*.
- [ ] Zero border radius (except circular selfie crop).
- [ ] TV sizes in `clamp()` with `vw`/`vh`; phone sizes in `px`/`rem`.
- [ ] Uppercase heavy hero + tracked uppercase label pair for every TV screen.
- [ ] All movement through `jump()` / `stepEase`, all CSS loops use `steps(1, end)`.
- [ ] Numbers use `.tabular`.
- [ ] Avatars never framed; use `thumb` in lists.
- [ ] Phone actions live in a fixed `BottomBar` with `min-h-[52px]` buttons.
- [ ] Respect `prefers-reduced-motion`.
