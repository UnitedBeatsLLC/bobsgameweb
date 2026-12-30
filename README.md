# bobsgameweb — the canonical build of bobbi's gayme

**bobbi's gayme** (display name since Dec 28, 2026; the game is Robert Pelloni's
life's-work **bob's game**) is a 2D action RPG / puzzle game with a custom
engine, in development across two decades. This repository is the canonical
build: a TypeScript + PixiJS web game that runs in the browser, with
Electron (desktop) and Capacitor (mobile) wrappers around the same build.

> **Play it free, right now:** https://bobsgame.com/play/
> Landing page: https://bobsgame.com/ · Music: https://bobsgame.com/music/
> Game server health: https://ws.bobsgame.com/healthz

Repo, handles, and the bobsgame.com domain keep the original "bob's game"
naming — the Dec 28 rename is display/branding only.

## Status (Dec 29, 2026)

- **Live and playable** in the browser at the link above. Version **3.1.67**
  (`VERSION.md` is the single version source for client, server, and the
  Electron main process).
- **World:** 257 maps (the Yuu house set, GENERIC1 houses, city and RPG
  areas), ECS world simulation, door system with per-facing placement and a
  play-the-open-frame door animation, dynamic weather (rain / snow / storm),
  a neurochemistry layer (serotonin / dopamine / adrenaline meters with a
  derived mood readout — design direction: serotonin becomes the magic
  resource; see `DESIGN_NOTES.md`), and a real health/blackout flow.
- **Puzzle game:** the falling-block puzzle engine with custom game types,
  multiplayer rooms over Socket.io, replays, ghost racing, and `#cartridge=`
  share links.
- **Editors, in-game:** Cutscene Editor (script → real CutsceneEngine
  preview), Event Sheet editor with working preview/save round-trip, Map
  Preview (read-only visits to any of the 257 maps), and canvas screen
  recording (WebM). The dashboard (Omni-Dashboard) launches everything;
  SIMPLE mode shows the curated set, ADVANCED shows all 50+ cards.
- **Server:** Node (`server/index.js`, port 6065) — Socket.io map/puzzle
  rooms, character/achievement persistence, and an NPC memory store
  (LanceDB `memories_v2`, 7,787 memories, Xenova/all-MiniLM-L6-v2 384-dim
  embeddings; the complete v1 history was migrated in on Dec 22, 2026).
- **Tests:** 55 suites / 2,378 assertions at last full run (Dec 23, 2026),
  plus typecheck (`npx tsc --noEmit`) as the ship gate. Push + deploy to
  production is automatic whenever the gate passes.

## The completion program

On Dec 15, 2026 Robert authorized finishing the whole game — **puzzle game →
RPG → MMO world → in-game store** — in verified, shippable stages, each
built to a playable state with no false-green. The program restarted active
building on Dec 29, 2026. Stage states:

1. **Foundation / playable core** — built and live. A formal closing pass
   (full traversal + save/reload + content checks) is the current work.
2. **Puzzle game** — engine live; completion gaps being re-measured against
   the current build before the remainder is built.
3. **RPG** — gated on Robert's story-scope ruling (design records are on his
   NAS; the ruling waits on those, by his word).
4. **MMO world** — the target is a persistent world (ruled Dec 16, 2026);
   today's Socket.io rooms are its first district. First buildable piece:
   the multiplayer in-game house editor (design fully ruled Dec 20, 2026 —
   sign-in by magic link / Google / password, public visiting, invite-only
   editing, persistent cloud houses in the GENERIC1 set).
5. **In-game store** — gated on Robert's store-model ruling (same NAS hold).

Design canon lives in `DESIGN_NOTES.md` (Robert's words, filed verbatim) —
read it before changing game design. The people and places in the game are
paraphrases from memory, deliberately not replicas.

## Frozen engines (port sources only)

- **okgame** (C++) — frozen. Documented as frozen; port material only.
- **bobsgameonlinejava** (Java) — frozen. Same status.

Per the Nov 19, 2026 consolidation ruling, everything worthwhile in the
frozen engines is ported here — rules, data, and playable features, not file
structures. No parallel engine work.

## Commands

```bash
npm ci                  # install
npm test                # full suite (node scripts/run-tests.mjs)
npx tsc --noEmit        # typecheck (ship gate, with the suite)
npx vite build          # production renderer build -> dist/renderer
node scripts/build-play-page.mjs   # generate dist/play-page (the /play/ page)
npm run dev             # Vite dev server
npm run server          # game server (server/index.js)
```

Deploy is scripted with rollback (`scripts/deploy-frontend-hetzner.sh`,
`scripts/deploy-with-rollback.sh`): the bundle installs to the Hetzner
webroot and the site stage (`/`, `/music/`, `/play/`) is re-installed after
every bundle swap.

## Honest notes

- bob's game's Kickstarter campaign **failed** — it was not funded. Do not
  describe it as funded anywhere.
- AdSense reviewed bobsgame.com on Dec 29, 2026 and found it not ready to
  show ads; nothing here promises ad revenue.
- The bobsgame.com domain renews Jan 7, 2027 (DreamHost) — renewal is
  Robert's hands-only item and is tracked outside this repo.
- There is no Wikipedia article claim beyond Robert's own disclosed
  conflict-of-interest edit requests.

## Layout

- `src/renderer/` — the game (engine, scenes, editors, UI)
- `src/main/` — Electron main process · `server/` — the Node game server
- `site/` — the landing + music pages (installed to the webroot root)
- `public/maps_v2/` — the 257-map world · `DESIGN_NOTES.md` — design canon
- `archive/` — retired docs and code, kept for reference (nothing deleted)
- `archive/docs-2026-12-29/` — the pre-rewrite operational runbooks and the
  through-v3.1.67 README / ROADMAP / TODO / HANDOFF
