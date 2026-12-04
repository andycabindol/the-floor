# The Floor

A family party game of territory and picture trivia. A TV (or laptop on the TV) shows the floor; one phone hosts. Everyone gets photographed into the lobby, the randomizer picks a challenger, neighbors duel on a chess clock, and the winner takes the loser's territory until one person owns the whole floor.

This is an original fan-made game. Branding, graphics, and sounds are original; it does not use broadcast assets.

## Quick start (one laptop, no accounts)

```bash
npm install          # also copies the MediaPipe runtime into public/mediapipe
npm run dev          # http://localhost:3000, reachable on your Wi-Fi
```

1. On the laptop connected to the TV, open `http://localhost:3000` and choose **Use this screen as the TV**. Press **Full screen** in the corner.
2. Scan the QR code on the TV with your phone. The phone becomes the host controller; the QR disappears.
3. On the phone: **Add player** for each person, take their photo, then **Set up game** and **Start game**.
4. Click anywhere on the TV once so the browser allows sound.

Everything after that is done from the phone. The laptop can be left alone.

Local mode keeps game state, photos, and library edits in `./.data` and syncs screens with Server-Sent Events. Nothing leaves your network.

### Phone camera

Browsers only allow a live camera preview on secure origins (`https://` or `localhost`). Over plain Wi-Fi (`http://192.168…`) the phone falls back to the native camera picker, which works fine. For the in-page live preview, run:

```bash
npm run dev:https    # self-signed certificate; accept the warning once on each device
```

Photos are processed on the phone: face detection (warns on no face or several faces), a square crop centred on the face, background removal (with a plain-crop fallback), manual pan/zoom, and compression to a 512px WebP plus a 160px thumbnail. MediaPipe models run from `/public/mediapipe`, so no CDN is needed.

## Environment variables

Copy `.env.example` to `.env.local`. Every variable is optional for local play.

| Variable | Where it is used |
| --- | --- |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Server only. Enables Supabase persistence. The service-role key is never sent to the browser. |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Browser Realtime subscription to the answer-free `session_public` table. |
| `ADMIN_PASSWORD` | Protects `/admin` (question library). Required when deployed; locally the library is open if unset. |
| `FLOOR_DATA_DIR` | Local storage folder (default `.data`). |

## Deploying (Vercel + Supabase)

Serverless hosts have no writable disk and no long-lived SSE connections, so a deployment needs Supabase.

1. Create a Supabase project.
2. Apply `supabase/migrations/20261118000000_the_floor.sql` with `supabase db push` or by pasting it into the SQL editor. It creates the tables, row-level security, the `floor_commit` function, the Realtime publication, and the public `avatars` and `questions` storage buckets.
3. Load the question library: `npm run seed:supabase -- --upload-images` (uses `.env.local`; uploads the bundled images to the `questions` bucket).
4. Import the repo in Vercel and set all five Supabase/admin variables. Deploy.

Phones and the TV then just open the deployed URL. HTTPS gives the phone a live camera preview.

## How it works

- `src/engine`: pure, deterministic game rules (`applyCommand`, `settle`). Every stage, clock, pass penalty, neighbor check, territory transfer, and undo is here and unit-tested.
- `src/server`: the authority. The host phone sends commands; the server checks the host token, applies them with optimistic versioning, records events and undo points, and stores the state. Time-based transitions (timeouts, end of animations) are applied by the server when any screen asks for a `tick`.
- Clocks are stored as server timestamps, so a refreshed TV or a phone that goes to sleep loses nothing. Both screens sample the server clock offset.
- The TV reads a sanitized snapshot (`toPublicState`) that never includes answers or alternates. Only the host token can read the full state.
- Host security: games created on a phone get a host token immediately. Games created on the TV show a one-time pairing QR that is exchanged for a token. **Host controls → Add another host phone** issues a fresh code. Tokens are stored hashed.
- Storage: `LocalStore` (files + SSE) or `SupabaseStore` (`floor_commit` RPC + Realtime on `session_public`).

Routes: `/` start, `/display/[id]` TV, `/host/[id]` phone, `/admin` question library, `/credits` image credits.

## Question library and image licensing

The bundled library (`data/seed/content.json`, images in `public/library`) has 27 categories and about 800 pictures across everyday, pop culture, Filipino, and holiday groups. Most images come from Wikimedia Commons under a free license (public domain, CC0, CC BY, or CC BY-SA), with creator, license, and source recorded per question and listed on `/credits`. Characters, movies, shows, and game characters (movie-characters, disney-pixar, marvel, pokemon, cartoons, video-games, tv-shows, holiday-movies) use official artwork instead of costume photos. That art is copyrighted and only fine for a private, unpublished game; replace it before sharing the project. Every picture was reviewed by hand; mismatched results were rejected rather than guessed at.

Rebuilding or extending the library:

```bash
npm run content:source       # query the Commons API for candidates (scripts/content/catalog.ts)
npm run content:download     # download candidates into data/sourcing/cache
python3 scripts/contact_sheets.py <category…>   # labelled sheets for review
# record picks/rejections in scripts/content/review.json
npm run content:build        # copy approved images, thumbnails, credits → data/seed/content.json
npm run validate -- --content data/seed/content.json   # broken, tiny, duplicate, unlicensed, or thin categories
```

Official artwork is a second pipeline. Run it after `content:build`, since the build rewrites the seed file:

```bash
npm run content:official     # gather candidates from wikis + PokeAPI (scripts/content/official.ts) → data/sourcing/official + review sheets
# review data/sourcing/official/sheets, record picks in scripts/content/official-review.json
npm run content:apply        # write images to public/library and patch data/seed/content.json
```

Hosts can also edit everything in `/admin`: add or upload images, set answers and alternates, difficulty, license fields, mark questions verified or disabled, reorder, and preview on a TV frame. Only verified, enabled questions are played. Images that fail to load on the TV are reported and skipped automatically.

## Tests

```bash
npm test             # engine unit tests + API integration tests (temp data dir)
npm run test:e2e     # Playwright: TV + phone play a full game (starts/reuses the dev server)
npm run typecheck && npm run lint
```

The end-to-end test covers TV pairing, rejection of an unpaired phone, registering players, setup, the duel rules (random category shuffle, correct, instant pass penalty), answers never reaching the TV, reloading the TV mid-duel, timeouts, the winner decision, pause/resume, the champion screen, final standings, and playing again.

## Host safety controls

From **Menu** on the phone: pause/resume, undo the last action (including a finished duel), set either clock, declare a duel winner, restart or skip a duel, return to the floor, reassign any tile, declare a champion, a sound board, mute the TV, reload the TV, add another host phone, view the event log, return to the lobby, and reset.
