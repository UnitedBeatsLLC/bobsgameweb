# ROADMAP — bobbi's gayme completion program

Rewritten Dec 29, 2026 to current status and scope. The previous roadmap
(phases 1–7, through v3.1.67) is preserved at
`archive/docs-2026-12-29/ROADMAP-through-v3.1.67.md`. Design canon:
`DESIGN_NOTES.md`. Program authorization: Robert, Dec 15, 2026 — finish the
whole game (puzzle game, RPG, MMO world, in-game store), in verified stages,
no false-green. Program restarted active building Dec 29, 2026.

## Stage 1 — Foundation / playable core · BUILT, closing pass ACTIVE

The web game is live at bobsgame.com/play: 257 maps, ECS world, doors with
open animation and ruled placement, weather, neurochemistry + health,
multiplayer puzzle rooms, in-game editors (cutscene, event sheet, map
preview, screen recording), LanceDB NPC memory (7,787 rows).

- [ ] **Closing pass (current work):** full traversal of the Yuu house set +
      GENERIC1 set, save/reload round-trip, basement-Nintendo content check
      (Robert's Dec 16 record). Output: a verified gap list; every gap is
      fixed ship-on-green or filed as a named item with its blocker.
- [ ] Known small debts the pass must also close or confirm: server-pill
      refresh crash (intermittent, MainMenuScene), doors.json sprite
      coverage audit (only 12 YUU maps have sprite entries; the rest use
      the default door), four-orientation door screenshot set, storm
      lightning + blackout visual capture.

## Stage 2 — Puzzle game completion · AUDIT NEXT

- [ ] Re-measure the completion gaps against the current build (the standing
      figures — 29 of 65 puzzle GameType fields missing, event-script
      execution depth — date from Nov 19, 2026 and are stale).
- [ ] Build the verified remainder to a playable, tested state.

## Stage 3 — RPG · GATED ON ROBERT'S RULING

Story scope (Q3) is held "wait for nas" (Robert, Dec 16, 2026): the NAS
design documents are the deciding source and recovery is Robert's hands
only. Nothing builds in this stage until the ruling lands. The
neurochemistry battle design (serotonin as the magic meter; HP as a
psyche-meter — `DESIGN_NOTES.md`, Dec 20, 2026) is the recorded design
direction for this stage's combat.

## Stage 4 — MMO world / persistent world · DESIGN RULED, SEQUENCED

Q5 ruled Dec 16, 2026: the persistent world is the target; today's
Socket.io rooms are its first district. Build order inside the stage:

- [x] **House editor Stage 0** — DONE Dec 30, 2026 (v3.2.0, live):
      authenticated accounts (magic link + Google + username/password,
      ruled R1) and the house persistence backend, cross-account
      isolation proven (41-test server suite + live probe). Password
      auth live; magic/Google activate on Robert's server-env
      credentials. This backend is also the MMO's account foundation.
- [ ] House editor Stage 1 — in-game single-player house editing
      (GENERIC1 set, R3), cloud-saved to the account, no session cap (the
      directive's "indefinitely").
- [ ] Stage 2 — multiplayer visiting (public visiting, R2; editing
      invite-only) and entry while the owner is offline (R5).
- [ ] Stage 3 — simultaneous live co-editing (R4), server-sequenced
      operation log reconciliation.
- [ ] Stage 4 — hardening for indefinite use.
- [ ] Persistent-world workstreams beyond housing: persistence layer and
      the map-generation pipeline (real map data + satellite imagery →
      pixel art, as influence/substrate — the world stays a paraphrase,
      never a replica).

## Stage 5 — In-game store · GATED ON ROBERT'S RULING

Store model / Bobcoin (Q4) held "wait for nas" with Q3. Nothing builds
until Robert rules.

## Standing rules for every stage

- Parity by default; nothing removed or narrowed, ever.
- Every stage ships only when its checks pass and its playable state is
  verified — never on a summary's say-so.
- Robert's gates stand: spending, credentials, irreversible deletions, and
  design questions the record doesn't settle come up as rulings, never
  around.
- Open program rulings: Q3, Q4 (above), Q6 (release order), Q8 (canonical
  original-repo link).
