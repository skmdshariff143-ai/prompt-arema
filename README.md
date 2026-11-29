# Prompt Arena

Prompt Arena is an educational browser game that teaches students and beginners how to write clear AI instructions, inspect what the AI understood, test real outputs, and revise prompts using factual evidence.

## Playable Worlds (Release 3)

1. **World 1 — Builder Lab ("Build a quiz for the college tech fest")**
   - Translates plain-English prompts into a validated quiz configuration rendered with trusted React components.
   - Runs automated interaction checks against the exact same reducer powering the playable quiz preview, reports factual expected-vs-actual results, replays failing interactions step by step, and honestly distinguishes rules supplied by the player's prompt (quoting exact verbatim phrases) from documented builder defaults.
2. **World 2 — Creative Studio ("Design the college tech-fest poster")**
   - Generates a vertical 3:4 poster via live Gemini image generation (`gemini-3.1-flash-lite-image` or `gemini-nano-banana-2.1`) and reviews the actual rendered image with a vision-capable model (`gemini-4-hydrogen`).
   - Separates prompt feedback from image feedback, preserves earlier posters in IndexedDB for side-by-side comparison, and provides a clearly labeled **Demo Poster** local fallback mode.
3. **World 3 — Fighter Arena ("Defend the Crystal" & Local 2-Player Prompt Duel)**
   - Enforces a strict 10-energy ability budget (`Strike 2`, `Block 3`, `Dash 3`, `Slow 4`), flags over-budget builds and unsupported powers before combat, and animates encounters in a deterministic seeded top-down 2D canvas arena.
   - Supports Solo Crystal Defense (30 simulated seconds against a lure-and-flank scout), local hotseat Two-Player Prompt Duels with private prompt locking, and saved deterministic replays (no repeat Gemini calls).
4. **World 4 — Data Detective ("Which stall earned the most?")**
   - Translates the player's prompt into a validated `DataAnalysisPlan` (metric, grouping, sort direction, requested evidence) via free-tier server-side Gemini (`gemini-4-hydrogen`) or an equally playable local Demo Mode.
   - Uses deterministic application code to calculate totals and rankings on a transparent Tech Fest stall dataset (`Robotics ₹10,000`, `Gaming ₹9,000`, `Food ₹6,650`), handles ambiguous prompts (`"Which stall did best?"`) with explicit clarification choices recorded separately from the original prompt, compares attempts side by side, and includes a **"Check my method"** round where Gaming refunds drop from 20 to 5 (`Gaming ₹11,250`).
5. **World 5 — Research Desk ("The venue changed. What should students know?")**
   - Gives players three short dated documents (`D1` Original event notice, `D2` Organizer’s venue update, `D3` Registration FAQ) readable before prompting and 1-tap accessible on phones.
   - Translates prompts into a validated `ResearchPlan` via free-tier server-side Gemini (`gemini-4-hydrogen`) or local Demo Mode, deterministically checks every fact and verbatim citation (validating both exact text match AND topic relevance), separates "followed your prompt" from "satisfied organizer's brief", credits requesting quotes only when the prompt asked for them, and includes a **"New evidence"** round (`D4` Organizer’s follow-up) that preserves the full-attendance condition while keeping the original 3-document attempt intact.
6. **Graduation Challenge ("One registration, one confirmation")**
   - Unlocks after completing Builder Lab and tests whether players can transfer duplicate-prevention rules from quiz scoring to an event registration workflow.

## Architecture & Configuration

- **Server-side AI (`server.ts`)**: All `@google/genai` SDK calls and `GEMINI_API_KEY` handling stay strictly on the Express backend. Every structured output is validated with `zod` before reaching the browser.
- **Configurable Models**: Set `GEMINI_TEXT_MODEL` (default `gemini-4-hydrogen`) and `GEMINI_IMAGE_MODEL` (default `gemini-3.1-flash-lite-image`) in environment variables or switch between allowed models in **Preferences**.
- **Demo Mode & Error Recovery**: If a live model is unavailable or hits a quota/permission error, Prompt Arena explains what happened, preserves the player's typed prompt verbatim, and lets them retry Live AI or switch to clearly labeled Demo Mode.
- **Persistence**: Progress, demonstrated skill evidence, drafts, attempts, and battle replays persist in `localStorage`; generated posters persist in `IndexedDB`.

## Future Expansion Outlines (Shared Mission Format)

Mission definitions live in `src/missions/registry.ts` separately from UI components so new worlds plug into the same Brief → Create → Inspect → Test → Compare loop:

1. **Kingdom Architect** — *Mission: "Keep Sunbridge running through winter."*
   - **Skill**: Resource-constrained systems design and tradeoff balancing.
   - **Inputs & Limits**: Fixed town map, 120 Gold / 80 Wood / 60 Food budget, 4 building types (Granary, Mill, Clinic, Watchtower).
   - **Evaluation**: 12-week deterministic town simulation checking starvation, warmth, and budget limits, with weekly ledger evidence.
2. **Communication Studio** — *Mission: "Announce the lab maintenance window to two audiences."*
   - **Skill**: Audience adaptation while preserving invariant facts.
   - **Inputs & Limits**: Same outage facts (Saturday 2–5 PM, backups unaffected) adapted for (a) first-year students and (b) faculty lab leads.
   - **Evaluation**: Checks factual consistency across both drafts, reading-level fit, and absence of jargon in the student notice.
3. **Client Quest** — *Mission: "Scope the campus lost-and-found tracker before building."*
   - **Skill**: Asking high-leverage clarifying questions to resolve ambiguity before generating a solution.
   - **Inputs & Limits**: Deliberately underspecified client email; player gets a budget of 3 clarifying questions to a simulated client persona before drafting the build prompt.
   - **Evaluation**: Checks whether the player uncovered the hidden requirements (photo upload limit, 30-day archive rule, campus ID verification) before submitting their final spec.
