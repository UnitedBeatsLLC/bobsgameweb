/**
 * Tests for the door open animation wiring (Robert, Dec 21 2026:
 * "wire the door open animation — play the open frame, then warp"):
 *  - doorOpenPlan returns the open-frame plan (frame 1, DOOR_OPEN_MS)
 *    only for a sprite that can play it (AnimatedSprite, >= 2 frames).
 *  - Graphics-fallback / frame-less / missing sprites get null
 *    (those doors warp immediately, as before).
 *  - TeleportSystem routes door use through scene.beginDoorTransition
 *    (animation first) when the scene provides it, and falls back to
 *    scene.changeMap when it doesn't.
 * Run: npx tsx src/__tests__/door-animation.test.ts
 */
import { doorOpenPlan, DOOR_OPEN_FRAME, DOOR_OPEN_MS } from "../renderer/engine/map/DoorSpriteGenerator";
import { TeleportSystem } from "../renderer/engine/ecs/systems/TeleportSystem";
import { TransformComponent } from "../renderer/engine/ecs/components/TransformComponent";
import { TeleportComponent } from "../renderer/engine/ecs/components/TeleportComponent";
import { CombatComponent } from "../renderer/engine/ecs/components/CombatComponent";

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

// --- doorOpenPlan ---
const animated = { totalFrames: 2, gotoAndStop(_f: number) {} };
assertEqual(doorOpenPlan(animated), { frame: 1, delayMs: 400 }, "2-frame AnimatedSprite -> open plan");
assertEqual(DOOR_OPEN_FRAME, 1, "open frame is frame 1");
assertEqual(DOOR_OPEN_MS, 400, "open frame shows for 400ms");
assertEqual(doorOpenPlan({ totalFrames: 5, gotoAndStop(_f: number) {} })?.frame, 1, "multi-frame sprite still opens on frame 1");
assertEqual(doorOpenPlan({ totalFrames: 1, gotoAndStop(_f: number) {} }), null, "single-frame sprite -> no plan");
assertEqual(doorOpenPlan({}), null, "Graphics-like object -> no plan");
assertEqual(doorOpenPlan({ totalFrames: 2 }), null, "no gotoAndStop -> no plan");
assertEqual(doorOpenPlan(null), null, "null sprite -> no plan");
assertEqual(doorOpenPlan(undefined), null, "undefined sprite -> no plan");

// --- TeleportSystem routing ---
function makeEntities() {
	const playerT = new TransformComponent();
	playerT.x = 100;
	playerT.y = 100;
	const combat = new CombatComponent();
	combat.isPlayer = true;
	const doorT = new TransformComponent();
	doorT.x = 100;
	doorT.y = 100;
	const teleport = new TeleportComponent();
	teleport.targetMapId = "TOWNYUUInside";
	teleport.targetX = 32;
	teleport.targetY = 48;
	teleport.width = 16;
	teleport.height = 16;
	const entities = new Map<number, Map<string, never>>();
	entities.set(1, new Map(Object.entries({ Transform: playerT, Combat: combat })) as never);
	entities.set(2, new Map(Object.entries({ Transform: doorT, Teleport: teleport })) as never);
	return entities;
}

// Scene WITH beginDoorTransition: animation hook wins, no direct warp.
{
	const calls: unknown[][] = [];
	const warps: unknown[][] = [];
	const sys = new TeleportSystem();
	(sys as unknown as { scene: unknown }).scene = {
		beginDoorTransition: (...a: unknown[]) => calls.push(a),
		changeMap: (...a: unknown[]) => warps.push(a),
	};
	sys.update(16, makeEntities() as never);
	assertEqual(calls, [["TOWNYUUInside", 32, 48, 2]], "TeleportSystem routes through beginDoorTransition with the door entity id");
	assertEqual(warps, [], "no direct changeMap when the animation hook exists");
}

// Scene WITHOUT the hook: direct warp, as before.
{
	const warps: unknown[][] = [];
	const sys = new TeleportSystem();
	(sys as unknown as { scene: unknown }).scene = {
		changeMap: (...a: unknown[]) => warps.push(a),
	};
	sys.update(16, makeEntities() as never);
	assertEqual(warps, [["TOWNYUUInside", 32, 48]], "fallback: direct changeMap when no animation hook");
}

console.log(`\ndoor-animation: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
