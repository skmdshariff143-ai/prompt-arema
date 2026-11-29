# Prompt Arena

Prompt Arena is an educational browser game that teaches students and beginners how to write clear AI instructions, inspect what the AI understood, test real outputs, and revise prompts using factual evidence. All six educational missions remain playable as a guest without an account or a paid API key.

## Playable Worlds

1. **World 1 — Builder Lab ("Build a quiz for the college tech fest")**
   - Translates plain-English prompts into a validated quiz configuration rendered with trusted React components.
   - Runs automated interaction checks against the same reducer powering the playable quiz preview, reports expected-vs-actual results, replays failing interactions step by step, and honestly distinguishes rules supplied by the player's prompt (quoting exact verbatim phrases) from documented builder defaults.
2. **World 2 — Creative Studio ("Design the college tech-fest poster")**
   - Generates a vertical 3:4 poster via live Gemini image generation (`gemini-3.1-flash-lite-image` or `gemini-nano-banana-2.1`) and reviews the rendered image with a vision-capable model, with a clearly labeled **Demo Poster** local fallback mode.
   - Separates prompt feedback from image feedback and preserves earlier posters in IndexedDB for side-by-side comparison.
3. **World 3 — Fighter Arena ("Defend the Crystal" & Local 2-Player Prompt Duel)**
   - Enforces a strict 10-energy ability budget (`Strike 2`, `Block 3`, `Dash 3`, `Slow 4`), flags over-budget builds and unsupported powers before combat, and animates encounters in a deterministic seeded 2D arena.
   - Supports Solo Crystal Defense, local hotseat Two-Player Prompt Duels with private prompt locking and one-click Demo recovery, and saved deterministic replays.
4. **World 4 — Data Detective ("Which stall earned the most?")**
   - Translates the player's prompt into a validated `DataAnalysisPlan` (metric, grouping, sort direction, requested evidence) via server-side Gemini or local Demo Mode.
   - Keeps pre-attempt briefs spoiler-free, computes totals and rankings deterministically from the Tech Fest dataset, completes as soon as the organizer's net-revenue question is answered (including on Attempt #1), handles ambiguous prompts with explicit clarification buttons logged separately, and includes an optional **"Check my method"** round on updated refund numbers.
5. **World 5 — Research Desk ("The venue changed. What should students know?")**
   - Presents three dated source documents (`D1`–`D3`) readable before prompting and 1-tap accessible on phones.
   - Deterministically checks facts and verbatim citations (validating both exact text match and topic relevance), separates "followed your prompt" from "satisfied organizer's brief", credits citations only when requested in the prompt, and includes a **"New evidence"** round (`D4`) plus optional Google Search grounding verification.
6. **Graduation Challenge ("One registration, one confirmation")**
   - Unlocks after completing Builder Lab and honors the exact identity rule the player writes (`student ID`, `email`, or `submission ID`) identically across Live AI and Demo Mode.
   - Tests all 6 registration events—normal signup, rapid double-click, second unique student, blank email, two students sharing an email, and one student changing email—with distinct `Expected:` and `Actual:` labels.
7. **Crystal Bastion 3D (Interactive Three.js Bonus Arena)**
   - Lazy-loaded on demand (`CrystalBastion3DWorld` + Three.js split out of the initial bundle). Handles unavailable WebGL contexts and mid-match context loss inside the app shell with one-click navigation to the 2D Fighter Arena or Mission Board.

## Clean Install, Runtime, and Verification

- **Supported Runtime & Package Manager**: Node.js `v22.x` (`v22.23.5` verified) and Bun `1.4.x` (`bun.lock` is the checked-in lockfile).
- **Frozen Clean Install**:
  ```bash
  bun install --frozen-lockfile
  ```
- **Development Server (port 3000)**:
  ```bash
  npm run dev
  ```
- **Production Build & Type Check**:
  ```bash
  npm run lint
  npm run build
  ```
- **Standard Verification Commands**:
  - `npm run test:engines` — runs the 20 Release 2 + Research Desk engine regression checks (`scripts/verify-release2.ts`).
  - `npm run test:reliability` — runs the Graduation student-ID, shared-device account isolation & draft sync, Data Detective spoiler-free brief, and production asset checks (`scripts/verify-reliability.ts`).
  - `npm run verify` — runs `lint`, `build`, `test:engines`, and `test:reliability`.
  - `npm run test:browser` — runs the desktop (`1280×800`) and phone (`390×844`) Chromium playtest suite (`scripts/playtest-browser.ts`).
  - `npm run test:browser:reliability` — runs WebGL-available & WebGL-unavailable 3D Bastion fallback, Live AI failure Demo recovery (Data Detective + Fighter Duel), Graduation student-ID, Data Detective first-attempt completion, and clean image decoding checks at desktop and phone viewports (`scripts/verify-new-features.ts`).
- **Browser Script Environment Variables**:
  - `BASE_URL` (default `http://127.0.0.1:3000`) — target dev or production preview server URL.
  - `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` or `CHROMIUM_PATH` — custom Chromium binary path (falls back to Playwright's installed Chromium if omitted).

## Architecture, Bundle Split, and Persistence

- **Server-side AI (`server.ts`)**: All `@google/genai` SDK calls and `GEMINI_API_KEY` handling stay strictly on the Express backend. Default text model is `gemini-3.1-flash-lite` (with `gemini-4-hydrogen` also selectable in **Preferences** or via `GEMINI_TEXT_MODEL`). Server error logs record only route, model, HTTP status, and error category—never API keys or raw player prompts.
- **Unconfigured Live Service & Recovery**: When the server reports no configured Gemini key, brand-new guests start in Demo Mode with an explanation of how to switch in Preferences, while existing players' saved preferences are respected. On any live failure, typed drafts and locked Fighter Duel prompts are preserved with one-click Demo Mode recovery.
- **Bundle Splitting & Artwork Optimization**:
  - Initial JS bundle: `1,588.21 kB` (gzip `417.06 kB`) → `965.99 kB` (gzip `261.56 kB`) after lazy-loading `CrystalBastion3DWorld` (`646.03 kB`, gzip `161.80 kB`).
  - Mission card artwork (`public/images/worlds/*.jpg`): optimized from `6.2 MB` total to `840 KB` total (`102–174 KB` per image) with `loading="lazy"` and `decoding="async"` on off-screen cards.
- **Account-Synced vs. Device-Only Data**:
  - **Account-synced (Cloud SQL, scoped per signed-in user)**: completed missions, demonstrated skills, prompt drafts across all 6 worlds, Crystal Bastion 3D leaderboard scores, and saved web search verifications.
  - **Device-only (`localStorage` scoped per guest or user UID + `IndexedDB`)**: full per-world attempt histories, saved deterministic battle replays, generated poster images, and local UI preferences (mode, models, reduced motion, Thought Process toggle).
  - Local storage is isolated by scope (`prompt_arena_state_v1` for guest, `prompt_arena_state_v1_user_<uid>` for each signed-in account). Signing out restores the guest's preserved save; signing into a second account never reads another user's local drafts; and a failed or stale cloud read never triggers a cloud overwrite.
