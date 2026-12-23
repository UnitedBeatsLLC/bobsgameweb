/**
 * Tests for the per-facing door render offset (doorRenderOffsetTiles),
 * as corrected by Robert on Dec 23 2026 ("doors at bottom of room that
 * open into nothing downward need to be down 2 tiles, doors that go
 * into rooms upward that are drawn over a hole in the wall going
 * upward need to be up 2 tiles"), applied as shifts from the Dec 20
 * 2026 rendering and superseding its values:
 *  - Down-facing doors: +2 tiles (moved DOWN 2 from the Dec 20 value 0).
 *  - Up-facing doors: 0 (moved UP 2 from the Dec 20 value +2, so the
 *    panel covers the hole in the wall).
 *  - Left / Right doors: +2 (not mentioned in the correction, unchanged).
 *  - Every door variant named in src/shared/doors.json is covered.
 *  - Unrecognized sprite names keep the historical +2.
 * Run: npx tsx src/__tests__/door-offset.test.ts
 */
import { doorRenderOffsetTiles } from "../renderer/engine/map/DoorSpriteGenerator";

let passed = 0,
	failed = 0;
function assertEqual(a: unknown, e: unknown, m: string) {
	if (JSON.stringify(a) === JSON.stringify(e)) {
		passed++;
		console.log(`  ✅ ${m}`);
	} else {
		failed++;
		console.error(`  ❌ ${m} — exp ${JSON.stringify(e)}, got ${JSON.stringify(a)}`);
	}
}

// Down-facing: +2 tiles (Dec 23 2026 correction — down 2 from Dec 20's 0)
assertEqual(doorRenderOffsetTiles("DoorDownBrownGoldKnob"), 2, "DoorDownBrownGoldKnob -> 2");
assertEqual(doorRenderOffsetTiles("DoorDownGraySilverKnob"), 2, "DoorDownGraySilverKnob -> 2");
assertEqual(doorRenderOffsetTiles("DoorDownDarkBrownGoldKnob"), 2, "DoorDownDarkBrownGoldKnob -> 2");
assertEqual(doorRenderOffsetTiles("DoorDownWhiteFrontDoor"), 2, "DoorDownWhiteFrontDoor -> 2");
assertEqual(doorRenderOffsetTiles("DoorDownWoodenShedDoorCutout"), 2, "DoorDownWoodenShedDoorCutout -> 2");

// Up-facing: 0 (Dec 23 2026 correction — up 2 from Dec 20's +2, covering the wall hole)
assertEqual(doorRenderOffsetTiles("DoorUpBrownGoldKnob"), 0, "DoorUpBrownGoldKnob -> 0");
assertEqual(doorRenderOffsetTiles("DoorUpGraySilverKnob"), 0, "DoorUpGraySilverKnob -> 0");
assertEqual(doorRenderOffsetTiles("DoorUpWhiteWindowKitchenSilverKnob"), 0, "DoorUpWhiteWindowKitchenSilverKnob -> 0");

// Side facings: +2 (unchanged by the Dec 23 correction)
assertEqual(doorRenderOffsetTiles("DoorLeftBrownGoldKnob"), 2, "DoorLeftBrownGoldKnob -> 2");
assertEqual(doorRenderOffsetTiles("DoorRightBrownGoldKnob"), 2, "DoorRightBrownGoldKnob -> 2");

// Unrecognized names keep the historical universal +2
assertEqual(doorRenderOffsetTiles("DoorMysteryKnob"), 2, "unrecognized Door* name -> 2");
assertEqual(doorRenderOffsetTiles("yuu"), 2, "non-door sprite name -> 2");
assertEqual(doorRenderOffsetTiles(""), 2, "empty name -> 2");

console.log(`\ndoor-offset: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
