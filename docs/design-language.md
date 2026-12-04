# THE FLOOR: Design Language

A complete reference for reusing the look, feel, motion and sound of THE FLOOR in another game, such as a spelling bee. It is written to be copy-paste friendly. Section 16 has the starter code and Section 15 maps each screen onto a spelling bee.

Companion doc: `docs/lobby-and-victory-design.md` goes deeper on the Add Player and Winning Player screens.

---

## 0. The idea in one paragraph

Black ink on white paper. Heavy uppercase type does the layout. Players are floating head cutouts, never framed. The only color on screen is a player's own color. Everything moves in a few held poses per second, like stop-motion, never smooth easing. A TV shows the spectacle, and a phone is the host's dense, hairline-ruled remote.

---

## 1. Principles

1. **Black on white, nothing else.** UI chrome is `#000` on `#fff`. Color means *a player* (territory, confetti, crown jewels) or *a loss* (red).
2. **Zero radius, zero shadow, zero gradient** on UI. `* { border-radius: 0 }`. The only round things are the selfie crop and the initials-avatar fallback.
3. **Boxes are drawn with borders.** 1px on phone, 3px on TV. Selection is shown by *inverting* (black fill, white text), not by tinting.
4. **Faces are the hero.** Floating transparent head cutouts with a faint drop shadow. No rings, cards or circles around them.
5. **Type is the layout.** A huge uppercase heavy word plus a tiny tracked uppercase label.
6. **Stop-motion.** Every movement is stepped at about 8fps. Idle loops hold poses (`steps(1, end)`).
7. **Two surfaces, one language.**
   - **TV:** sized in `vw`/`vh`/`clamp()`, no cursor, nothing to tap, read from across a room.
   - **Phone:** `px`/`rem`, 44–56px touch targets, hairline rules, one fixed bottom action bar.
8. **Red is sacred.** Red only appears for strikes, penalties, time-outs and destructive actions. It is never a player color.
9. **Deterministic chaos.** Randomness (positions, confetti, wobble) is seeded, so every screen and re-render agrees.

---

## 2. Design tokens

### 2.1 Colors

| Token | Hex | Tailwind | Use |
| --- | --- | --- | --- |
| `--ink` | `#000` | `text-ink`, `border-ink`, `bg-ink` | Text, borders, primary fill, inverted panels |
| `--bg` | `#fff` | `bg-paper` | Every background |
| `--dim` | `#666` | `text-dim` | Labels, helper text, "vs", secondary numbers |
| `--soft` | `#eee` | `bg-soft` | Pressed state, disabled-primary fill, list dividers |
| `--disabled` | `#aaa` | n/a | Disabled text and border |
| `--strike` | `#e3000f` | `text-strike` | Loss, pass penalty, time-out, destructive |
| Grid hairline | `#f2f2f2` | n/a | `.tv-floor-lines` background |
| Board empty tile | `#f4f4f4` + `#dcdcdc` hairline | n/a | Unowned tiles |
| Avatar fallback | `#e9e9e9` | n/a | Initials circle |
| Primary pressed | `#333` | n/a | `.btn-primary:active` |
| Crown yellow | `#ffc400` | n/a | Champion crown body |

### 2.2 Player colors

12 hand-picked, red excluded, **unique per player**:

```
#2f6bff blue    #1faa59 green   #ffc400 yellow  #8e4dff purple
#ff8a00 orange  #00b8c4 teal    #ff5fa8 pink    #9bd400 lime
#8b5a2b brown   #1b2a6b navy    #c2189b magenta #5c6b7a slate
```

Past 12 players, extra hues are generated (HSL, 15° steps from 15° to 345°, three brightness levels, so no reds). The next player gets the generated color farthest from every color already used. Helpers live in `src/engine/colors.ts`:

| Helper | Purpose |
| --- | --- |
| `nextColor(used)` | A color nobody is using |
| `withUniqueColors(players)` | Repairs duplicates or missing colors |
| `colorOf(player)` | The player's color, falling back to a seed-based palette pick |
| `lighten(hex, 0..1)` | Mix toward white (the randomizer highlight uses `0.62`) |
| `inkOn(hex)` | `#000` or `#fff` by luminance (`> 150` → black) |

**Rule:** text on a player-color fill always uses `inkOn(color)`.

### 2.3 Typography

- Font: **DM Sans Variable** (`@fontsource-variable/dm-sans`), then DM Sans, then system sans.
- Only three looks: **800 uppercase** (heroes, names, answers), **700 uppercase tracked** (labels), **400/600 sentence case** (body and helper text).
- Numbers that change always use `.tabular` (`font-variant-numeric: tabular-nums`).

**TV scale**

| Class / inline | Size | Weight | Case | Tracking | Use |
| --- | --- | --- | --- | --- | --- |
| `.tv-hero` | `clamp(3rem, 11vw, 10rem)` | 800 | UPPER | -0.02em | Page titles |
| `.tv-sub` | `clamp(2rem, 6.5vw, 5.5rem)` | 400 | normal | -0.02em | Sub-lines ("5 players. One champion.") |
| `.tv-label` | `clamp(0.9rem, 1.3vw, 1.4rem)` | 700 | UPPER | 0.12em | Status lines, captions (color `--dim`) |
| Player name (vs) | `clamp(2rem, 5vw, 5rem)` | 700 | UPPER | normal | Beside giant faces |
| Player name (panel) | `clamp(1.4rem, 2.8vw, 3rem)` | 700 | UPPER | normal | Duel side panels |
| Clock | `clamp(3rem, 7.4vw, 8rem)` | 800 | n/a | normal | Tabular countdown |
| Category / header title | `clamp(1.6rem, 3.4vw, 3.6rem)` | 800 | UPPER | normal | Duel header, "Winner" |
| Category box | `clamp(1.4rem, 3.2vw, 3.2rem)` | 800 | UPPER | normal | Fixed reveal box |
| Heading inline | `clamp(1.4rem, 3vw, 3rem)` | 800 | UPPER | normal | Floor top bar, "NAME captures 4 tiles" |
| Big result word | `clamp(3rem, 8vw, 9rem)` | 800 | UPPER | normal | "Paused", "Time", "Decided" |
| Countdown digit | `42vh` (`GO` = `22vh`) | 800 | n/a | normal | 3, 2, 1, GO |
| "Correct" stamp | `clamp(2.4rem, 6.4vw, 7rem)` | 800 | UPPER | normal | Over the image, with a white text-stroke |
| Corner text | `12px` | 600 | n/a | normal | Mute, Full screen, hints |

**Phone scale**

| Class / inline | Size | Weight | Use |
| --- | --- | --- | --- |
| Page title (home) | `clamp(3rem, 16vw, 5.5rem)` | 800 UPPER | App name |
| Screen title | `1.25rem` | 700 | `<h2>` |
| Big name / headline | `1.6–2.2rem` | 800 UPPER | Challenger, winner, versus line |
| Answer to read aloud | `clamp(2.2rem, 11vw, 3.6rem)` | 800 UPPER | Host's answer card |
| List row | `1.05–1.1rem` | 600 | Names, categories |
| `.section-label` | `0.8rem` | 700 UPPER, 0.06em | Dim label above blocks |
| `.label` | `0.85rem` | 400 | Dim, above inputs |
| `.helper` | `0.85rem` | 400 | Dim explanation |
| `.btn` / `.btn-lg` | `1rem` / `1.1rem` | 600 | Buttons |
| `.input` | `18px` | n/a | Prevents iOS zoom |

### 2.4 Spacing and layout

- **TV:** everything in `vw`/`vh`. Common gaps: `1.5vh`, `3vh`, `1.5vw`, `3vw`; page padding `2–6vw`. Header band `11–12vh`; main stage `80vh`.
- **Phone:** content column `max-w-[560px]`, side padding `14px`, bottom padding `pb-28` to clear the fixed bar, gaps `10px` between buttons and `gap-4`/`gap-5` between blocks.
- **Borders:** TV `3px solid #000` for primary boxes, `2px` for stat dividers and standing rows. Phone `1px solid #000`.

### 2.5 Backgrounds

| Surface | Background |
| --- | --- |
| Default | Pure white |
| Lobby, vs, board (TV) | `.tv-floor-lines`: 1px `#f2f2f2` lines on a `6vw` square grid, centered |
| Overlays | `bg-white/90` (pause, welcome), `bg-white/80` (challenger selected), `bg-white` (end-of-duel card) |
| Inverted panel | `#000` with `#fff` text |
| Loss panel | `--strike` fill with white text and red border |

---

## 3. Components

### 3.1 Phone controls

```
.btn          min 44px · 1px border · white fill · 600 weight
.btn-primary  black fill, white text (pressed #333)
.btn-strike   red text + red border
.btn-lg       min 56px, 1.1rem
.btn-link     underlined text button, no border
.input        52px tall, 1px border, 18px text
.notice       1px bordered info box, 10×12 padding, 0.9rem
```

States: pressed → `--soft` fill. Disabled → `#aaa` text and border (primary disabled → `--soft` fill).

**Segmented control** (setup): a row of `.btn flex-1`, the active one is `.btn-primary`, and later buttons get `border-l-0` so borders don't double.

**Stepper:** `[ − ] [ value ] [ + ]`. Both buttons are `h-12 w-12`, and the value cell has `border-y` and `tabular`.

**Row (list item):** `border-t border-ink py-[10px]`, flexed. **Active row = inverted** (`bg-ink text-paper px-2`).

**Field:** `border-t border-ink py-3` with a `.label` above, the control, and an optional `.helper` below.

**Details/summary:** used for "problem" or advanced options. The summary is plain text (marker hidden), underlined when it carries meaning.

### 3.2 Phone chrome

- **Sticky header** (`border-b border-ink`): app name 1rem 800 UPPER, then below it `CODE · Stage label` in `.helper`. The code is `font-semibold tracking-[0.15em]` in ink. A red `· reconnecting` appears when offline. A `Menu` button sits on the right.
- **BottomBar:** `fixed inset-x-0 bottom-0 border-t border-ink bg-paper pb-[env(safe-area-inset-bottom)]`, inner row `max-w-[560px] px-[14px] py-[10px] gap-[10px]`, children `flex-1 min-h-[52px]`. Normally two buttons: secondary on the left, **primary on the right**.
- **Duel action bar** (special): a stack of a `96px` black **CORRECT** button (`2rem`, 800, UPPER, wide tracking) over a `64px` outlined **PASS · −Ns** button. Resume replaces Correct when paused.
- **Toast:** black rectangle, white `0.95rem` text, floats above the bar and auto-dismisses at 4.5s.
- **Confirm modal:** `bg-white/90` scrim, centered `max-w-[420px]` card with `border border-ink p-4`, title 1.25rem bold, helper body, then `Cancel` (focused by default) and a `btn-primary` confirm.
- **Sheet:** full-screen white, title row with `border-b` and a `Close` button, scrolling content.
- **Haptics:** `navigator.vibrate(12)` on commands, `35` on Correct.
- **Wake lock** is held while the host screen is open.

### 3.3 TV chrome

- **`.tv`:** `position: fixed; inset: 0; overflow: hidden; background: #fff; cursor: none`.
- **Scene switching:** a crossfade of `jump(0.35)` through `AnimatePresence mode="wait"`. Scenes are keyed by *family* (`lobby`, `floor`, `vs`, `duel`, `over`) so moving within a family doesn't re-fade.
- **Corner controls:** `Full screen` and `Mute` at top-right (`12px`, 50% opacity, full on hover). "Click anywhere to enable sound" is a bordered chip at the bottom-right until audio unlocks. "Reconnecting…" is dim `12px` text at the bottom-left.
- **Global pause:** a full-screen `bg-white/90` overlay with `PAUSED` (`clamp(3rem, 9vw, 9rem)` hero) over `.tv-label` "The host will resume shortly".
- **Loading and error:** a centered `.tv-label` ("Connecting…") or a hero ("Game not found") with the code in a label.

### 3.4 Avatar

`<Avatar player size idle thumb inverted />`

- Head cutout, `object-contain`, `filter: drop-shadow(0 1px 1px rgba(0,0,0,.28))`.
- Inverted (on black or red): `drop-shadow(0 0 2px #fff) drop-shadow(0 0 6px rgba(255,255,255,.35))`.
- Fallback: `#e9e9e9` circle (white when inverted), bold black initials (max 2), font size `size × 0.36`.
- `thumb` selects the small image for lists.
- `idle="float" | "wiggle"` applies the stepped CSS loops with per-player variables from `motionVars(seed, kind)`:

| Var | float | wiggle |
| --- | --- | --- |
| `--dur` | 3.4–5.2s | 2.4–4.2s |
| `--delay` | negative 0–4s | negative 0–4s |
| `--tilt` | 2.5–5.5° | 1.5–3.5° |
| `--bob` | −6 to −16px | n/a |

Typical sizes: TV lobby `9–15vh` (shrinks with count), duel panel `22vh`, vs `38vh`, challenger selected `40vh`, champion `32vh`, phone list `48px`, phone mini clock `34px`, phone hero `110–140px`.

### 3.5 The board tile (FloorGrid)

- Grid of square cells (`cellPx = min(vw*0.9/cols, vh*0.76/rows)`), outer border `max(2, cellPx*0.022)px` black.
- Owned tile: background is the player's color, text is `inkOn(color)`. Only *one* representative tile shows the avatar (`cellPx * 0.56`) and the name (uppercase bold, `max(12, cellPx*0.085)px`, +0.02em tracking).
- **Territory outline:** edges that border a *different* owner get the thick black line. Interior edges between same-owner tiles are a `0.5px` `rgba(0,0,0,.16)` hairline. This makes territories read as merged shapes.
- Unowned/inactive tile: `#f4f4f4` with an inset `0.5px #dcdcdc` hairline.
- **Focus:** non-focused owners dim to `opacity .2`. **Pulse:** focused territory runs `.anim-glow` in its own color with a white wash on top.
- **Capture:** tiles flip one by one (`rotateX -180 → 0`, `jump(0.5)`), `perCellMs` apart.
- **Deal:** tiles fly in from the board center (`scale 0.35 → 1.22 → 1`, random rotation).

---

## 4. Motion system

### 4.1 The core rule

```ts
export const JUMP_FPS = 8;
export function stepEase(frames: number) {
  const n = Math.max(2, Math.round(frames));
  return (t: number) => Math.min(1, Math.ceil(t * n - 1e-9) / n);
}
export function jump(seconds = 0.4, fps = JUMP_FPS) {
  return { duration: seconds, ease: stepEase(seconds * fps) };
}
```

Use it for **every** on-screen move (`motion/react`): `transition={jump(0.4)}`. Never use springs or `easeInOut`.

### 4.2 Standard durations

| Move | Duration |
| --- | --- |
| Value flip / quick state | `jump(0.18–0.25)` |
| Pop in / slide in / panel scale | `jump(0.3–0.4)` |
| Scene crossfade | `jump(0.35)` |
| Board / large reveal | `jump(0.5–0.6)` |
| Title / hero entrance | `jump(1)` |
| Background hand-off | `jump(1.2)` |

### 4.3 Standard entrance patterns

| Pattern | initial → animate |
| --- | --- |
| Pop in (avatar joins) | `{scale 0, y 80, opacity 0}` → `{1, 0, 1}` |
| Pop out | exit `{scale 0, opacity 0}` with `jump(0.3)` |
| Slide from side (vs) | `x: ±60vw, rotate: ±8°` → `0, 0` with `jump(0.4)` |
| "vs" slam | `scale 3, opacity 0` → `1, 1`, delay `.35s` |
| Label fade-up | `y 20, opacity 0` → `0, 1` |
| Winner banner | `y 30, scale .6, opacity 0` → `0, 1, 1`, delay `.3s` |
| Counter change | re-key, `scale 1.25` → `1` |
| Result word overshoot | `scale [0, 1.3, 0.9, 1.05, 1]` over `jump(0.7)` |
| Countdown digit | `scale 2.2, opacity 0` → `1, 1`; exit `scale .6, opacity 0` (`jump(0.2)`) |
| Active side takes the stage | `scale 1.06 → 1` when it becomes active (re-keyed) |
| Overlay | opacity 0 → 1, scene content scale `0.94 → 1` |

### 4.4 Idle CSS animations (all `steps(1, end)`, held poses)

| Class | Effect | Used on |
| --- | --- | --- |
| `.anim-float` | Bob and tilt through 6 held poses | Lobby avatars |
| `.anim-wiggle` | Rotate ±tilt with a `1.03` scale | Avatars on stage, deck top card |
| `.anim-hop` | translateY −1.6vh and rotate −6° / 4° / −2° (0.9s) | Champion name letters (delay `i × 0.11s`) |
| `.anim-pulse` | `scale 1.06` and opacity .75 (1s) | Emphasis |
| `.anim-glow` | Colored box-shadow growing 0 → 3.2vw and back (1.1s) | Selectable opponents |
| `.anim-glow-wash` | White overlay opacity 0 → .5 → .2 (1.1s) | Glow companion |

All are disabled under `prefers-reduced-motion`.

### 4.5 Stepped loops with Motion

- **Riffle** (shuffling cards): keyframes `x ±5vh`, `y 0/−2vh/0/2vh`, `rotate ±9°` over `0.48s`, `repeat: Infinity`, `ease: t => t >= 1 ? 1 : 0` (hard cuts).
- **Chevrons** (whose turn): five SVG chevrons slide `−2vw → 2vw` over `0.5s` with `stepEase(4)`, opacity ramping `.25 → .97`. They point toward the active player.
- **Low-time clock pulse:** `scale [1, 1.08, 1]` over `jump(0.5)`, infinite.
- **Sunburst rotation:** 360° over 24s with `stepEase(96)`.

---

## 5. Sound

All **TV-only**, via Web Audio (`src/client/audio.ts`). Mostly synthesized (oscillators and noise through a compressor), with two samples.

**Principles:** short, punchy and slightly retro (square, saw, triangle with a sub-bass thump). A mute button always exists. Audio unlocks on the first click or key press.

| Cue | Sound |
| --- | --- |
| `playerAdded` | Rising sine 420→980 Hz plus a high triangle chirp |
| `startGame` | Noise riser, then a saw chord with sub |
| `tick` | Tiny square click (1800 Hz, 35 ms) with a sine 900 Hz. Used for shuffle and randomizer |
| `categoryTick` | Triangle 520 Hz and square 1040 Hz blip. Every category swap and deal |
| `randomizerSelect` | Sub drop with a major arpeggio of saws and a hi-noise |
| `opponentSelected` | Two square notes plus a sub |
| `beep` / `countdown` | Square 660 Hz and sine 82 Hz, per second |
| `go` / `duelStart` | Bright square and saw, 55 Hz sub, hi-noise |
| `correct` | **Sample** `/audio/correct.mp3`: a "ding" trimmed to start on the hit (fallback: two sines at 988 and 1319 Hz) |
| `wrong` | Two detuned low squares (150 and 157 Hz), a buzz |
| `pass` | Falling triangle 700→260 Hz and noise |
| `lowTime` | Tick every second at ≤5s |
| `timeExpired` | Detuned low saws with sub |
| `capture` | Rising 5-note triangle run and noise |
| `victory` | 4 rising saws, then a held 5-note chord and sub |
| Music (calm) | Generated 96 BPM pulse: sine bass roots (55 / 65.41 / 49 / 58.27 Hz), triangle plinks. Used in lobby, floor and standings |
| Music (tense) | **Sample** `/audio/duel.mp3`, looped, during the active duel only |

Levels: sfx `0.9`, music `0.35` (played at `×0.6`). Music fades in 0.13s and out 0.33s. Music stops while paused.

Cues are scheduled by the server (`cue.at`), and the display plays each cue **once**, offset by `(cue.at − now)`. Cues older than 2.5s are skipped.

---

## 6. Screen catalog

Every screen is TV (spectacle) plus phone (control). One row per game stage.

| Stage | TV | Phone |
| --- | --- | --- |
| `LOBBY` | Floating heads, title, count, code and QR | Player list, Add player, Set up game |
| `GAME_SETUP` | Same lobby, label "Getting ready" | Settings form |
| `GAME_INTRO` | Welcome title card, then deck shuffle, then deal | "Intro is playing" and Skip |
| `GRID_IDLE` | Board and "The randomizer is next" | Board mini-map and Spin |
| `RANDOMIZER` | Tiles lighten in turn | Reroll / Reveal now |
| `CHALLENGER_SELECTED` | Giant head, name and "You've been selected" | Challenger card |
| `OPPONENT_SELECTION` | Neighbors glow, then VS | Neighbor list and mini-map |
| `CATEGORY_SELECTION` | VS and category box cycling | Category list / "TV will reveal" |
| `DUEL_INTRO` | VS, category box, 3-2-1-GO | First answer and Start countdown |
| `DUEL_ACTIVE` / `DUEL_PAUSED` | Duel board | Answer, Correct, Pass |
| `DUEL_RESULT` | Winner and loser panels, "Decided/Time" | Result card |
| `TERRITORY_TRANSFER` | Tiles flip one by one | Result and mini-map |
| `WINNER_DECISION` | Board focus on winner | Keep playing / Return |
| `GAME_OVER` | Champion reveal, then standings | Champion, view toggles, replay |

### 6.1 Home (`/`, phone web)

- Title `THE FLOOR` (`clamp(3rem,16vw,5.5rem)`, 800, UPPER, tight), tagline in `text-xl`, helper below.
- Sections with `.section-label` headings: Start (primary "Host a new game on this phone", secondary "Use this screen as the TV"), a connect-code input (`uppercase tracking-[0.2em]`) with an `Open display` button, and a Resume list (`border-t` rows, code at `tracking-[0.15em]` on the left, role in `.helper` on the right).
- Footer links: `.btn-link .helper`.

### 6.2 Lobby (TV)

See `docs/lobby-and-victory-design.md` §5.3. Floating `anim-float` heads, centered `.tv-hero` plus `.tv-label` plus count, a game code at the bottom-left and a QR card at the bottom-right.

### 6.3 Game intro (TV)

1. **Welcome overlay** (`bg-white/90`): `.tv-label` "Welcome to" → `.tv-hero` "The Floor" (scale .6 → 1) → `.tv-sub` "N players. One champion."
2. **Shuffle:** a 3-card deck is centered over the board. Each card is **a player-colored box** (`3px` border, rotated) holding the thumb avatar and the name. The top card changes every `110ms` (`tick` sound). The cards underneath *riffle*.
3. **Deal:** the deck shrinks as cards are dealt and tiles fly out from the center onto their owner's position. Label: "Shuffling the floor", then "Taking your places".

### 6.4 Floor board (TV)

- **Top bar** (`h-[11vh]`, 3 columns): left `The Floor` wordmark (800 UPPER), center = the **heading** for the current stage (re-keyed fade-down), right = "**N** remaining" (number bold, word dim, tabular).
- **Heading forms:** a `.tv-label` alone ("The randomizer is next", "Randomizer"), or a name plus label pair: **NAME** (800 UPPER) beside `.tv-label` ("Choose your opponent", "captures 4 tiles", "now owns 9 tiles", "3 wins in a row · Keep playing or return to the floor").
- The board sits below, centered, and scales to `0.98` during the randomizer.
- **Challenger selected overlay:** `bg-white/80`, a `40vh` head pops from `scale .3, y 120`, hero name (`clamp(3rem, 8vw, 8rem)`), label "You've been selected".
- **Opponent selection:** neighbors glow in their colors. Once picked, the board is covered by the VS scene.

### 6.5 VS scene (TV)

- `.tv-floor-lines` background. Two sides, each `34vw` wide, are a `38vh` wiggling head, a name (`clamp(2rem, 5vw, 5rem)` bold UPPER) and a `.tv-label` ("5 tiles"). They slide in from opposite edges with a slight rotation. Between them is `vs` (`clamp(3rem, 9vw, 9rem)`, **light weight, dim**) slammed in from `scale 3`.
- **Category box (static):** below, `mt-[5vh]`, `width min(72vw, 42rem)`, `height clamp(4.2rem, 9vh, 6.5rem)`, `border 3px ink`, white fill, centered 800 UPPER text (`clamp(1.4rem, 3.2vw, 3.2rem)`), single line truncated. **The box never changes size.** During the spin the words simply swap inside it on a pre-scheduled frame list, with a `categoryTick` sound per swap. The text stays black and does not flash or flip.
- Status labels at the bottom: "Picking a category" / "Choosing a category" / "Get ready".
- **Countdown:** the composition dims to `opacity .25, scale .94`, and the digit (`42vh`, 800, tabular) stamps in per second, then `GO` (`22vh`).

### 6.6 Duel (TV)

Layout: header `12vh`, then a `grid-cols-[23vw_1fr_23vw]` row `80vh` tall with `gap-[1.5vw] px-[2vw]`.

- **Header:** `.tv-label` "Duel N" over the category name (`clamp(1.6rem, 3.4vw, 3.6rem)` 800 UPPER).
- **Side panel** (`border-[3px]`, full height, centered column): avatar (`22vh`, wiggle), name, the **clock**. Panel states:

| State | Panel look |
| --- | --- |
| Waiting (not active) | White, opacity `.32`, scale `.94`, avatar scale `.9` |
| **Active** | **Inverted**: black fill, white text, scale 1, avatar `1.12` |
| Winner | Inverted, avatar `1.3`, "WINNER" banner at the top |
| Loser | `--strike` fill and border, white text |
| Low time (≤5s, active) | Clock pulses `scale [1, 1.08, 1]`, tick every second |

- **Pass penalty:** a red `−N` (`clamp(2.4rem, 5.6vw, 6rem)`) appears above the clock and falls `−7vh → 14vh`, fading over 1.2s.
- **Center stage:** a `border-[3px]` white box holding the image (`object-contain`, preloaded off-screen so it never half-paints; enters `opacity 0, scale 1.04 → 1`, `jump(0.18)`).
  - **Correct** flash: giant black "CORRECT" with a thick **white** text-stroke (`WebkitTextStroke: 1.2vh #fff; paintOrder: stroke fill`), 0.7s, `stepEase(3)`.
  - **Paused:** white card, `PAUSED` (`clamp(3rem, 8vw, 9rem)`) and the label "Clocks are stopped".
  - **Ended:** white card, **"Decided"** (black) or **"Time"** (red) with the overshoot pop, then `.tv-sub` "NAME wins" fades up.
- **Chevron strip** (`h-[6vh]`) under the stage points toward the player whose turn it is.

### 6.7 Territory transfer, winner decision, game over

See §6.4 and `docs/lobby-and-victory-design.md` §6 for the champion reveal and final standings.

### 6.8 Phone panels

Common anatomy: **title row** → **one-line helper** → **content** → **BottomBar**.

| Screen | Content |
| --- | --- |
| Lobby | Numbered list with 48px heads, reorder arrows, TV-link notice (code and QR), bar: `Add player` and `Set up game` (primary) |
| Setup | Field rows: floor size, starting time (stepper), pass penalty (stepper), difficulty, start positions, categories (segmented plus checklist), randomizer, animation speed, sound (segmented plus 2 sliders). Bar: `Back` / `Start game` |
| Intro | h2, mini-board, `Skip intro` |
| Grid idle | "The floor" plus "N players remaining · N duels played", mini-board, `Spin the randomizer` |
| Randomizer | h2, helper, mini-board, bar: `Reroll` / `Reveal now` |
| Challenger | `section-label`, 140px avatar, name 2rem 800 UPPER, bar: `Reroll` / `Choose opponent` |
| Opponent | Mini-board (tap neighbors), neighbor rows (active = inverted), bar: `Back` / `Challenge NAME` |
| Category | **Proposed** card (`border-[3px]`, label "The TV will reveal", name `clamp(2rem, 9vw, 3rem)`), `Reveal on TV`, two half buttons. Or a grouped list with "N new" counts (red when low). Bar: `Cancel duel` |
| Duel intro | Section label (category), `A vs B` (light "vs"), first-answer card (`border-[3px]`, 2.2rem), countdown digit (4rem), `Start countdown` |
| Duel | Two-cell clock pair (active cell inverted, tabular `1.6rem`), category and "NAME's turn" row, answer card (`border-[3px]`, giant uppercase, "Also accept: …"), image preview, `Pause`, `Skip image`, `More`, then the fixed Correct / Pass stack |
| Result | Winner head (120px), "NAME wins", two-cell stats ("N correct · N passed"), mini-board, `<details>` Undo / Replay |
| Winner decision | Head, name, streak text, mini-board, bar: `Return to the floor` / `Keep playing` |
| Game over | Champion card, four large buttons (toggle view, replay, lobby, new game), bar `Play again with same players` |

**Mini-board:** the same `FloorGrid` in `compact` mode (smaller borders and avatar), width `min(532, viewport − 28)`, height cap `320`.

---

## 7. Copywriting voice

- Short, declarative, host-friendly. No exclamation marks. No emoji.
- TV labels are **uppercase tracked statuses**: "Waiting for players", "Shuffling the floor", "Picking a category", "Get ready", "Choose your opponent", "Clocks are stopped".
- TV heroes are one or two words: "The Floor", "Paused", "Decided", "Time", "Winner", "Correct", "GO".
- Phone buttons are verbs, sentence case: "Add player", "Spin the randomizer", "Reveal on TV", "Skip image". The primary action *names its object*: "Challenge Ben".
- Phone helpers explain consequences: "Undo puts the duel back exactly where it was, paused."
- Destructive confirmations always state what is safe: "Cancel this duel? Nobody loses territory."
- Counts are pluralized correctly (`1 tile` / `2 tiles`).

---

## 8. State and data conventions (useful to copy)

- **Server-authoritative:** the server owns the clock, the question order and the cue schedule. Clients render `now = serverNow()` (offset-corrected).
- **Two views of one state:** `PublicState` for the TV (no host token, no secrets), `GameState` for the host phone.
- **Phone commands:** idempotent (`recentCommandIds`), double-tap guarded (`inflight` ref), turn-sequenced (`turnSeq`) so a stale Correct press is ignored.
- **Undo** is first-class: every phone result screen offers it.
- **Reduced motion:** all CSS loops stop.
- **Preloading:** the TV preloads the next images and reports broken ones so they are skipped.

---

## 9. Image and avatar pipeline

- Player photo → face detect → crop → background removal → `encodeAvatar` → full image plus thumb, uploaded to `/api/sessions/:id/avatar` (`src/client/face.ts`).
- Quiz images are `.jpg` with a `-t.jpg` thumbnail, shown `object-contain` on white inside a 3px black box.
- Brand logos are icon-only marks flattened on white (no wordmark).

---

## 10. Do and don't

**Do**
- Use inversion (black fill, white text) for "active", "selected" and "winner".
- Keep both TV and phone *flat*: borders and type only.
- Give every number `.tabular`.
- Give every repeating motion a hold (`steps(1, end)`), and give every tween `jump()`.
- Use player colors on big fields (tiles, sunburst, confetti) and keep chrome black and white.

**Don't**
- No rounded corners, drop shadows on UI, gradients, or blurs. The only shadow is the faint lift under a head cutout.
- No smooth easing or springs.
- No color on text except red for losses, or `inkOn()` over a player color.
- No red player colors.
- No boxes that change size. Boxes are fixed, and the content inside changes.
- No frames or circles around faces.

---

## 11. Accessibility and responsiveness

- Touch targets ≥ 44px, with the main phone actions at 52–96px.
- Input text 18px so iOS doesn't zoom.
- `prefers-reduced-motion` disables all CSS loops.
- TV contrast is pure black on white. Dim text is `#666` (4.5:1 on white).
- Safe-area insets respected (`viewportFit: cover`, `env(safe-area-inset-bottom)`).
- Phone content never exceeds 560px, centered on larger screens.

---

## 12. File map

| Concern | File |
| --- | --- |
| Tokens, classes, keyframes | `src/app/globals.css` |
| Font and viewport | `src/app/layout.tsx` |
| Stepped motion | `src/components/jump.ts` |
| Avatar and idle vars | `src/components/Avatar.tsx` |
| Player colors | `src/engine/colors.ts` |
| Board tiles | `src/components/FloorGrid.tsx` |
| TV scenes | `src/components/display/{LobbyScene,FloorScene,VsScene,DuelScene,VictoryScene,DisplayApp}.tsx` |
| Phone panels | `src/components/host/{LobbyPanel,SetupPanel,GamePanels,SelfieCapture,HostMenu,HostApp,ui}.tsx` |
| Sound | `src/client/audio.ts`, `public/audio/{duel,correct}.mp3` |
| Timings | `src/engine/defaults.ts` |
| Home | `src/app/page.tsx` |

---

## 13. Timings reference (`src/engine/defaults.ts`)

| Item | Normal | Fast (×0.6) |
| --- | --- | --- |
| Randomizer | 5000 ms | 3000 |
| Countdown | 3000 ms | n/a |
| Category spin delay | 1400 ms | n/a |
| Category spin | 4200 ms | 2520 |
| Result hold | 3500 ms | 2100 |
| Transfer base / per tile | 1800 / 160 ms | 1080 / 96 |
| Intro welcome / shuffle | 1200 / 2400 ms | 720 / 1440 |
| Deal per card | clamp(80–360, 2600 ÷ players) ms | ×0.6 |
| Starting clock | 20 s (5–90, step 5) | n/a |
| Pass penalty | 1 s (0–10, step 1) | n/a |
| Players | 2 to 40 | n/a |

---

## 14. Layout wireframes

**TV: duel**

```
┌───────────────────────────────────────────────────────────────┐
│                        DUEL 3                                 │  header 12vh
│                    CAPITAL CITIES                             │
├─────────────┬───────────────────────────────┬─────────────────┤
│  ┌───────┐  │ ┌───────────────────────────┐ │  ┌───────────┐  │
│  │ HEAD  │  │ │                           │ │  │   HEAD    │  │
│  │ NAME  │  │ │          IMAGE            │ │  │   NAME    │  │
│  │ 0:14  │  │ │                           │ │  │   0:09    │  │
│  └───────┘  │ └───────────────────────────┘ │  └───────────┘  │
│  inverted   │        › › › › ›  (chevrons)  │   dim .32       │
└─────────────┴───────────────────────────────┴─────────────────┘
```

**TV: vs**

```
         ┌ HEAD 38vh ┐        vs        ┌ HEAD 38vh ┐
         │  NAME     │      (light,     │   NAME    │
         │  5 TILES  │       dim)       │  4 TILES  │
         └───────────┘                  └───────────┘
              ┌──────────────────────────────┐
              │        CATEGORY BOX          │  3px border, fixed size
              └──────────────────────────────┘
                       PICKING A CATEGORY
```

**Phone: standard**

```
┌ THE FLOOR                         [≡ Menu]┐
│ ABCD · Duel                               │ sticky header, border-b
├───────────────────────────────────────────┤
│ Screen title                              │
│ one-line helper                           │
│ ─────────────────────────────────────     │
│ content rows, border-t each               │
│                                           │
├───────────────────────────────────────────┤
│ [ Secondary ]        [ PRIMARY ]          │ fixed BottomBar
└───────────────────────────────────────────┘
```

---

## 15. Spelling bee mapping

A game with the same bones: lobby → turns → eliminations → champion.

### 15.1 Reuse unchanged

Tokens, type classes, `.btn`/`.input`/`.notice`, `.tv`, `.tv-floor-lines`, `jump()`, `Avatar` + `SelfieCapture`, the lobby, `BottomBar`/`Sheet`/`Toast`/`ConfirmModal`, the audio engine, the champion reveal (`VictoryScene`) and the final standings, the pause overlay, the cue scheduling.

### 15.2 Replace

| The Floor | Spelling bee |
| --- | --- |
| Board of territories | A **bench / line-up**: a row or grid of player cards, or none at all. If kept, use player-color tiles whose tiles are *letters* |
| Duel between 2 | **Round**: one speller on stage at a time (a single big panel), with the others as small thumbs along the bottom |
| Image box | **Word box:** a `3px` bordered white box. Show the *prompt* (definition, sentence, audio icon) rather than a picture |
| Answer card on phone (host reads aloud) | **Word card:** giant uppercase word, with pronunciation, part of speech, definition and sentence in dim text |
| Correct / Pass buttons | **Correct** (96px black) and **Wrong** (64px outlined, red text on press). Optional: *Repeat word*, *Definition*, *Sentence* as `.btn` row |
| Clock per player | A single **round timer**, or per-spell timer (`tabular`, 7.4vw) |
| Pass penalty `−N` red fall | Replace with a **red "MISS"** stamp, or strike marks (see 15.4) |
| Territory capture | **Elimination:** the knocked-out player's panel turns `--strike`, their head tumbles off, and the line-up closes |
| Category box | **Round / difficulty box** (e.g. "ROUND 4 · 6 LETTERS"), the same fixed-size box |
| Randomizer | **Next speller** picker: same lighten-in-turn animation over thumbs |
| VS scene | **Stage entrance:** head slides in from the side, name in 5vw, `.tv-label` "Round 4" |
| "N remaining" | "**N** spellers left" |
| Standings "N wins" | "N words" or "out in round N" |
| Champion stats | Words correct / Rounds survived / Longest word / Game time |

### 15.3 The letter tile (new component, same language)

- Square, `border-[3px] border-ink`, white fill, 800 UPPER letter, `clamp(2.4rem, 6vw, 6rem)`.
- Tiles for a word sit in a row, `gap-[1vw]`, each tile `~8vw` square.
- **Reveal:** letters appear one at a time with `jump(0.3)`. Each new letter pops in `scale 1.25 → 1`.
- **Correct word:** each tile fills with the player's color and flips text to `inkOn(color)`, cascading left to right at `0.11s` per tile (the `.anim-hop` delay). Sound `correct`.
- **Wrong letter:** that tile gets `border-color` and text `--strike` (**never a red fill**), and the right letter appears underneath in black. Sound `wrong`.
- **Blank slots** (for spoken spelling): empty bordered squares that fill in as the host marks letters.
- Wrong-letter or "strikes" indicator: three small squares, `3px` border; each miss fills one solid `--strike`.

### 15.4 Stage layout (TV)

```
┌───────────────────────────────────────────────────────────────┐
│ THE BEE                  ROUND 4 · 6 LETTERS         7 LEFT   │ top bar
├───────────────────────────────────────────────────────────────┤
│                                                               │
│                  ┌──────── HEAD 32vh ────────┐                │
│                  │          NAME             │                │
│                  └───────────────────────────┘                │
│                                                               │
│             [ S ][ P ][ E ][ L ][  ][  ]                      │ letter tiles
│                                                               │
│                  NOW SPELLING                                 │ .tv-label
│                                                               │
│  ◉ ◉ ◉ ◉ ◉ ◉ ◉     (thumbs of the other spellers, dim)       │
└───────────────────────────────────────────────────────────────┘
```

- The active speller is **inverted** (black panel, white text, head `1.12×`). Other spellers stay at `opacity .32`.
- When a speller is eliminated, the panel flips to `--strike` fill with white text and the head tumbles (720°) out.
- "Word on the board" reveal: letters hop (`.anim-hop`) once the word is finished.

### 15.5 Phone host screen

```
┌ THE BEE                           [≡ Menu]┐
│ ABCD · Round 4                            │
├───────────────────────────────────────────┤
│ section-label  RACHEL'S TURN              │
│ ┌───────────────────────────────────────┐ │
│ │   NECESSARY                           │ │ 3px border, giant word
│ │   (adjective) needed                  │ │ dim definition
│ └───────────────────────────────────────┘ │
│ [ Repeat ] [ Definition ] [ Sentence ]    │
│ [ Pause ]  [ Skip word ]  [ More ]        │
├───────────────────────────────────────────┤
│ [        CORRECT   (96px, black)        ] │
│ [      WRONG (64px, outlined)           ] │
└───────────────────────────────────────────┘
```

### 15.6 Sound for a bee

Keep the engine. Map: `tick` for letter reveals, `categoryTick` for the next-speller picker, `correct` for a right word, `wrong` for a miss, `timeExpired` for a time-out, `lowTime` under 5s, `capture` for an elimination, `victory` for the champion, and calm music in lobby and between rounds. If a tense bed is wanted, loop a sample during the active speller only.

### 15.7 New-screen checklist

- [ ] White page, black ink, `--dim` for secondary text, one accent color *per player*.
- [ ] Zero radius (except the selfie crop and initials avatar).
- [ ] TV sizes in `clamp()` with `vw`/`vh`. Phone sizes in `px`/`rem`.
- [ ] A hero (800 UPPER) and a tracked label (`.tv-label`) on every TV screen.
- [ ] All movement through `jump()`/`stepEase`. All CSS loops use `steps(1, end)`.
- [ ] Numbers use `.tabular`.
- [ ] Faces are never framed. Lists use `thumb`.
- [ ] Phone actions live in a fixed `BottomBar` (`min-h-[52px]`), with the primary on the right.
- [ ] Active/selected = inverted. Loss = `--strike`. No other color on chrome.
- [ ] Boxes are fixed-size. Only content changes.
- [ ] `prefers-reduced-motion` respected.
- [ ] Sounds are scheduled by the server cues and play once.

---

## 16. Starter kit (copy these into a new project)

### 16.1 `globals.css` (tokens, controls, TV, motion)

```css
@import "tailwindcss";

:root {
  --ink: #000; --bg: #fff; --dim: #666; --line: #000;
  --soft: #eee; --disabled: #aaa; --strike: #e3000f;
  font-family: "DM Sans Variable", "DM Sans", -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif;
  color-scheme: light;
}
@theme inline {
  --color-ink: var(--ink); --color-paper: var(--bg); --color-dim: var(--dim);
  --color-soft: var(--soft); --color-disabled: var(--disabled); --color-strike: var(--strike);
  --font-sans: "DM Sans Variable", "DM Sans", -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif;
}
@layer base {
  * { border-radius: 0; }
  html, body { background: var(--bg); color: var(--ink); -webkit-tap-highlight-color: transparent; }
  body { min-height: 100dvh; }
}
.tabular { font-variant-numeric: tabular-nums; }

@layer components {
  .btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 44px; padding: 10px 14px;
    background: var(--bg); color: var(--ink); border: 1px solid var(--line); font-weight: 600; font-size: 1rem; line-height: 1.1;
    text-align: center; user-select: none; touch-action: manipulation; }
  .btn:active:not(:disabled) { background: var(--soft); }
  .btn-primary { background: var(--ink); color: var(--bg); }
  .btn-primary:active:not(:disabled) { background: #333; }
  .btn:disabled { color: var(--disabled); border-color: var(--disabled); background: var(--bg); }
  .btn-primary:disabled { background: var(--soft); }
  .btn-strike { color: var(--strike); border-color: var(--strike); }
  .btn-link { border: 0; padding: 0; min-height: 0; background: none; text-decoration: underline; font-weight: 400; }
  .btn-lg { min-height: 56px; font-size: 1.1rem; }

  .input { width: 100%; border: 1px solid var(--line); background: var(--bg); padding: 0 12px; height: 52px; font-size: 18px; }
  .label { display: block; font-size: .85rem; color: var(--dim); margin-bottom: 4px; }
  .section-label { font-size: .8rem; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; color: var(--dim); }
  .helper { font-size: .85rem; color: var(--dim); }
  .notice { border: 1px solid var(--line); padding: 10px 12px; font-size: .9rem; }

  .tv { position: fixed; inset: 0; overflow: hidden; background: var(--bg); cursor: none; }
  .tv-hero { font-size: clamp(3rem, 11vw, 10rem); font-weight: 800; text-transform: uppercase; line-height: 1; letter-spacing: -.02em; }
  .tv-sub { font-size: clamp(2rem, 6.5vw, 5.5rem); font-weight: 400; line-height: 1.1; letter-spacing: -.02em; }
  .tv-label { font-size: clamp(.9rem, 1.3vw, 1.4rem); font-weight: 700; text-transform: uppercase; letter-spacing: .12em; color: var(--dim); }
  .tv-floor-lines {
    background-image: linear-gradient(to right, #f2f2f2 1px, transparent 1px), linear-gradient(to bottom, #f2f2f2 1px, transparent 1px);
    background-size: 6vw 6vw; background-position: center center;
  }
}

/* Stepped idle loops (held poses). Variables set per avatar via motionVars(seed). */
@keyframes floor-float {
  0% { transform: translate3d(0,0,0) rotate(calc(var(--tilt,3deg) * -1)); }
  17% { transform: translate3d(0,calc(var(--bob,-10px) * .5),0) rotate(calc(var(--tilt,3deg) * -.3)); }
  34% { transform: translate3d(0,var(--bob,-10px),0) rotate(var(--tilt,3deg)); }
  50% { transform: translate3d(0,calc(var(--bob,-10px) * .6),0) rotate(calc(var(--tilt,3deg) * .4)); }
  67% { transform: translate3d(0,0,0) rotate(calc(var(--tilt,3deg) * -.4)); }
  84% { transform: translate3d(0,calc(var(--bob,-10px) * .3),0) rotate(calc(var(--tilt,3deg) * .9)); }
}
@keyframes floor-wiggle {
  0% { transform: rotate(calc(var(--tilt,2deg) * -1)) scale(1); }
  20% { transform: rotate(var(--tilt,2deg)) scale(1.03); }
  40% { transform: rotate(calc(var(--tilt,2deg) * -.4)) scale(1); }
  60% { transform: rotate(calc(var(--tilt,2deg) * .8)) scale(1.02); }
  80% { transform: rotate(calc(var(--tilt,2deg) * -.8)) scale(1); }
}
@keyframes floor-hop {
  0% { transform: translateY(0) rotate(0); }
  25% { transform: translateY(-1.6vh) rotate(-6deg); }
  50% { transform: translateY(0) rotate(4deg); }
  75% { transform: translateY(.6vh) rotate(-2deg); }
}
@keyframes floor-pulse { 0% { transform: scale(1); opacity: 1; } 50% { transform: scale(1.06); opacity: .75; } }
@keyframes floor-glow {
  0% { box-shadow: 0 0 0 0 var(--glow,#000); }
  20% { box-shadow: 0 0 1.2vw .2vw var(--glow,#000); }
  40% { box-shadow: 0 0 2.4vw .8vw var(--glow,#000); }
  60% { box-shadow: 0 0 3.2vw 1.2vw var(--glow,#000); }
  80% { box-shadow: 0 0 1.6vw .4vw var(--glow,#000); }
}
@keyframes floor-glow-wash { 0% {opacity:0} 20% {opacity:.12} 40% {opacity:.32} 60% {opacity:.5} 80% {opacity:.2} }

.anim-float  { animation: floor-float calc(var(--dur,4s) * .55) steps(1,end) var(--delay,0s) infinite; will-change: transform; }
.anim-wiggle { animation: floor-wiggle calc(var(--dur,3s) * .4) steps(1,end) var(--delay,0s) infinite; will-change: transform; }
.anim-hop    { animation: floor-hop .9s steps(1,end) infinite; }
.anim-pulse  { animation: floor-pulse 1s steps(1,end) infinite; }
.anim-glow   { animation: floor-glow 1.1s steps(1,end) infinite; }
.anim-glow-wash { animation: floor-glow-wash 1.1s steps(1,end) infinite; }

@media (prefers-reduced-motion: reduce) {
  .anim-float, .anim-wiggle, .anim-pulse, .anim-glow, .anim-glow-wash, .anim-hop { animation: none; }
}
```

### 16.2 `layout.tsx` essentials

```tsx
import "@fontsource-variable/dm-sans";
import "./globals.css";

export const viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#ffffff" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body className="antialiased">{children}</body></html>;
}
```

### 16.3 Motion and color helpers

Copy `src/components/jump.ts`, `src/components/Avatar.tsx` and `src/engine/colors.ts` verbatim. Dependencies: `motion` (for `motion/react`), `@fontsource-variable/dm-sans`, `tailwindcss` v4.

### 16.4 Stat row (champion, standings)

```tsx
<div className="flex divide-x-2 divide-ink">
  {stats.map((s) => (
    <div key={s.label} className="px-[2.5vw] text-center">
      <div className="tabular font-extrabold" style={{ fontSize: "clamp(1.8rem, 4vw, 4.5rem)", lineHeight: 1 }}>{s.value}</div>
      <div className="tv-label mt-[0.5vh]">{s.label}</div>
    </div>
  ))}
</div>
```

### 16.5 Inverted active panel

```tsx
<motion.div
  className="flex h-full flex-col items-center justify-center border-[3px] border-ink px-[1.5vw]"
  animate={{
    opacity: active || result ? 1 : 0.32,
    scale: active || won ? 1 : 0.94,
    backgroundColor: lost ? "var(--strike)" : active || won ? "#000" : "#fff",
    color: lost || active || won ? "#fff" : "#000",
  }}
  transition={jump(0.25)}
  style={{ borderColor: lost ? "var(--strike)" : "#000" }}
/>
```

### 16.6 Fixed-size reveal box

```tsx
<div
  className="mt-[5vh] flex w-[min(72vw,42rem)] items-center justify-center overflow-hidden border-[3px] border-ink bg-white px-[2vw] text-center font-extrabold uppercase"
  style={{ height: "clamp(4.2rem, 9vh, 6.5rem)", fontSize: "clamp(1.4rem, 3.2vw, 3.2rem)" }}
>
  <span className="block max-w-full truncate whitespace-nowrap">{text ?? "\u00a0"}</span>
</div>
```
