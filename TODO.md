# TODO — bobsgameweb (current, rewritten Dec 29, 2026)

Open items only. Completed history through v3.1.67 is preserved at
`archive/docs-2026-12-29/TODO-through-v3.1.67.md`; the program view is
`ROADMAP.md`; design canon is `DESIGN_NOTES.md`.

## Active — completion program

- [ ] **Stage 1 closing pass** — Yuu house + GENERIC1 traversal,
      save/reload round-trip, basement-Nintendo content check → verified
      gap list (see ROADMAP Stage 1).
- [ ] **Stage 2 gap re-measurement** — puzzle GameType field coverage and
      event-script execution depth, measured against the current build
      (Nov 19 figures are stale).

## Known defects / debts

- [x] **Server-pill crash (intermittent):** MainMenuScene's server-status
      refresh interval could throw "Cannot set properties of null (setting
      'fill')" at `updateServerPillsVisuals` after the dashboard pops —
      the interval touches destroyed Pixi Text styles. Found Dec 19, 2026;
      FIXED Dec 29, 2026 (commit 125714f0): a destroyed pill (label or
      container) is now treated as no pill and the write is skipped.
- [x] **White rectangle on /play/ (cloud browser only):** SETTLED
      Dec 30, 2026 by the /diag/ pixel probe (Robert approved, board
      33(b); commits f5c90f3d + 0116de7e). The probe's census found
      exactly ONE canvas (the main game canvas) and ONE iframe (the
      YouTube player, bottom-right); at every sampled point inside
      the rectangle's footprint the main canvas is on top and its
      pixels are black / room colors — while the screenshot shows
      the white plainly. The white is painted OUTSIDE the page, in
      the cloud browser's compositor/display layer: an environment
      artifact, not a game defect, and no game code can fix it.
      (Leading hypothesis, unproven: a video-overlay-sized surface —
      ~225×154 vs the iframe's 256×142 — misplaced to the top-right;
      a blue-outlined element peeks below its bottom edge in the same
      out-of-page layer.) Evidence: bobsgameweb-parity
      M1-DIAG-EVIDENCE-2026-12-30.md. Robert's Edge look stays
      welcome as a real-browser confirmation; nothing is blocked on
      it. The probe stays live at bobsgame.com/diag/ (diag-gated;
      production unaffected).
- [ ] **E1 stage playback, live confirmation:** the Cutscene Stage plays
      correctly locally; its live cloud pass stalled on the opening fade
      (consistent with cloud rAF throttling + instant-press input). Same
      Edge look closes it.
- [ ] **doors.json coverage audit:** only 12 YUU maps (19 doors) have
      sprite entries; the other ~245 maps' doors use the default
      DoorDownBrownGoldKnob sprite.
- [ ] **Four-orientation door screenshot set** — never produced as a set
      (Dec 23, 2026 produced before/after pairs for one Down door and the
      hallway Up doors).
- [ ] **Storm lightning + blackout flow** — unit-tested and code-verified,
      never captured visually in a browser pass.
- [ ] **yuu-entity.test.ts runs zero tests** (empty suite) — recheck and
      either fill or remove honestly.
- [ ] **11 moderate npm vulnerabilities** (transitive, no non-breaking
      fix available) — carried from the old TODO; re-audit on the next
      dependency pass.
- [ ] **BQt native bridge, last slice:** Qt UI embed (needs a Qt build) —
      the protocol/codec/session layers and live room smokes passed at
      v3.1.63–3.1.67. NOTE Dec 29, 2026: `submodules/bobui` is missing from
      this working tree (found deleted, unstaged — not by this lane);
      resolve before any bridge work.

## Queued builds (design settled, sequenced)

- [x] **House editor Stage 0** — DONE Dec 30, 2026 (Robert ruled
      build, board 33(a); shipped v3.2.0, commit 595e012c, LIVE):
      accounts (magic link + Google + username/password, R1) + house
      persistence backend (SQLite, server-sequenced op log, revision
      gate, no furniture cap) with the cross-account isolation matrix
      proven by 41 server acceptance tests + a live probe. Password
      auth is live now; magic link + Google activate when Robert sets
      RESEND_API_KEY/MAIL_FROM and GOOGLE_CLIENT_ID/SECRET in the
      server env (until then both answer an honest 503). Next:
      Stage 1 in-game editing.
- [ ] **UI variation harness extension** — more per-surface layout
      variants (carried from the old TODO).
- [ ] **Parity Stage 2 audit (storefront)** and **Stage 3 audit
      (Electron/Capacitor wrappers + narrow-viewport mobile)** — never
      formally audited.

## Robert's calls (not lane work)

- [ ] Q3 RPG story scope · Q4 store model / Bobcoin — both "wait for nas."
- [ ] Q6 release order · Q8 canonical original-repo link.
- [ ] MapEditor's fate — wire into the house-editor work, or retire
      honestly (it is orphaned today; its "entity tool" still just
      alert()s).
- [ ] Package identity — package.json still names the app `okgame`
      (appId `com.bobsgame.okgame`); renaming touches the desktop app's
      identity/userData. Version was synced to 3.1.67 on Dec 29, 2026.
- [ ] `OPENAI_API_KEY` on the Hetzner server env — live GPT NPC dialogue
      stays on its deterministic fallback until set (credential; Robert's
      hands).
- [ ] AdSense on bobsgame.com — Google said "not ready" Dec 29, 2026;
      fix-vs-park is Robert's decision.
- [ ] bobsgame.com domain renewal — Jan 7, 2027, DreamHost $21.99,
      Robert's hands.
