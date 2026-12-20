/**
 * Tests for the per-facing door render offset (doorRenderOffsetTiles):
 *  - Down-facing doors get NO downward shift (Robert, Dec 20 2026:
 *    at the old universal +2 they sat two tiles too low).
 *  - Up / Left / Right doors keep the +2-tile shift (up-facing doors
 *    were verified perfect at +2; side doors verified flush at +2).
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

// Down-facing: no shift (the Dec 20 2026 fix)
assertEqual(doorRenderOffsetTiles("DoorDownBrownGoldKnob"), 0, "DoorDownBrownGoldKnob -> 0");
assertEqual(doorRenderOffsetTiles("DoorDownGraySilverKnob"), 0, "DoorDownGraySilverKnob -> 0");
assertEqual(doorRenderOffsetTiles("DoorDownDarkBrownGoldKnob"), 0, "DoorDownDarkBrownGoldKnob -> 0");
assertEqual(doorRenderOffsetTiles("DoorDownWhiteFrontDoor"), 0, "DoorDownWhiteFrontDoor -> 0");
assertEqual(doorRenderOffsetTiles("DoorDownWoodenShedDoorCutout"), 0, "DoorDownWoodenShedDoorCutout -> 0");

// Up-facing: +2 (verified perfect — do not disturb)
assertEqual(doorRenderOffsetTiles("DoorUpBrownGoldKnob"), 2, "DoorUpBrownGoldKnob -> 2");
assertEqual(doorRenderOffsetTiles("DoorUpGraySilverKnob"), 2, "DoorUpGraySilverKnob -> 2");
assertEqual(doorRenderOffsetTiles("DoorUpWhiteWindowKitchenSilverKnob"), 2, "DoorUpWhiteWindowKitchenSilverKnob -> 2");

// Side facings: +2 (verified flush in their walls)
assertEqual(doorRenderOffsetTiles("DoorLeftBrownGoldKnob"), 2, "DoorLeftBrownGoldKnob -> 2");
assertEqual(doorRenderOffsetTiles("DoorRightBrownGoldKnob"), 2, "DoorRightBrownGoldKnob -> 2");

// Unrecognized names keep the historical universal +2
assertEqual(doorRenderOffsetTiles("DoorMysteryKnob"), 2, "unrecognized Door* name -> 2");
assertEqual(doorRenderOffsetTiles("yuu"), 2, "non-door sprite name -> 2");
assertEqual(doorRenderOffsetTiles(""), 2, "empty name -> 2");

console.log(`\ndoor-offset: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
