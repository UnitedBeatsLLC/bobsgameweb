/**
 * Tests for the Preview Room session module (MapPreview):
 *  - request/consume handoff (exactly once)
 *  - return point saved once (chained previews keep the original)
 *  - auto-end rule (door transitions end a preview; the preview's own
 *    begin/exit navigations don't)
 *  - banner DOM contract (label names the map; Exit button fires the
 *    callback) — with a minimal document stub.
 * Run: npx tsx src/__tests__/map-preview.test.ts
 */
let passed = 0, failed = 0;
function assert(c: boolean, m: string) { if (c) { passed++; console.log(`  ✅ ${m}`); } else { failed++; console.error(`  ❌ ${m}`); } }
function assertEqual(a: unknown, e: unknown, m: string) { if (JSON.stringify(a) === JSON.stringify(e)) { passed++; console.log(`  ✅ ${m}`); } else { failed++; console.error(`  ❌ ${m} — exp ${JSON.stringify(e)}, got ${JSON.stringify(a)}`); } }

// Minimal document stub for the banner functions
class FakeEl {
	id = "";
	textContent = "";
	style: { cssText: string } = { cssText: "" };
	children: FakeEl[] = [];
	listeners = new Map<string, (() => void)[]>();
	constructor(public tag: string) {}
	appendChild(c: FakeEl): FakeEl { this.children.push(c); return c; }
	addEventListener(t: string, fn: () => void): void {
		const arr = this.listeners.get(t) ?? []; arr.push(fn); this.listeners.set(t, arr);
	}
	click(): void { for (const fn of this.listeners.get("click") ?? []) fn(); }
	remove(): void { fakeDoc.body.children = fakeDoc.body.children.filter((c) => c !== this); }
}
const fakeDoc = {
	body: new FakeEl("body"),
	byId: new Map<string, FakeEl>(),
	createElement(tag: string): FakeEl { return new FakeEl(tag); },
	getElementById(id: string): FakeEl | null {
		const walk = (el: FakeEl): FakeEl | null => {
			if (el.id === id) return el;
			for (const c of el.children) { const hit = walk(c); if (hit) return hit; }
			return null;
		};
		return walk(fakeDoc.body);
	},
};
(globalThis as any).document = fakeDoc;

import {
	requestMapPreview,
	consumeMapPreviewRequest,
	saveMapPreviewReturnPoint,
	getMapPreviewReturnPoint,
	setActivePreviewMap,
	getActivePreviewMap,
	isMapPreviewActive,
	beginPreviewNavigation,
	endPreviewNavigation,
	shouldAutoEndPreview,
	clearMapPreview,
	showMapPreviewBanner,
	hideMapPreviewBanner,
	__resetMapPreviewForTests,
} from "../renderer/engine/map/MapPreview";

// ============================================================
// Request handoff
// ============================================================
console.log("\n🗺 MapPreview request handoff");
__resetMapPreviewForTests();
assertEqual(consumeMapPreviewRequest(), null, "no request -> consume returns null");
requestMapPreview("TOWNMapA");
assertEqual(consumeMapPreviewRequest(), "TOWNMapA", "request consumed once");
assertEqual(consumeMapPreviewRequest(), null, "second consume returns null (exactly once)");
requestMapPreview("TOWNMapB");
requestMapPreview("TOWNMapC");
assertEqual(consumeMapPreviewRequest(), "TOWNMapC", "latest request wins before consume");

// ============================================================
// Return point: saved once
// ============================================================
console.log("\n🗺 MapPreview return point");
__resetMapPreviewForTests();
assertEqual(getMapPreviewReturnPoint(), null, "no return point initially");
saveMapPreviewReturnPoint({ map: "YuusRoom", x: 100, y: 200 });
saveMapPreviewReturnPoint({ map: "OtherMap", x: 1, y: 2 });
assertEqual(getMapPreviewReturnPoint(), { map: "YuusRoom", x: 100, y: 200 }, "return point saved once — chained previews keep the original");
clearMapPreview();
assertEqual(getMapPreviewReturnPoint(), null, "clear() drops the return point");
saveMapPreviewReturnPoint({ map: "NewHome", x: 5, y: 6 });
assertEqual(getMapPreviewReturnPoint()?.map, "NewHome", "return point can be saved again after clear");

// ============================================================
// Auto-end rule
// ============================================================
console.log("\n🗺 MapPreview auto-end rule");
__resetMapPreviewForTests();
assert(!shouldAutoEndPreview(), "no preview active -> transitions don't auto-end");
setActivePreviewMap("TOWNMapA");
assert(isMapPreviewActive() && getActivePreviewMap() === "TOWNMapA", "active map recorded");
assert(shouldAutoEndPreview(), "active + door transition -> auto-end");
beginPreviewNavigation();
assert(!shouldAutoEndPreview(), "active + own navigation -> no auto-end");
endPreviewNavigation();
assert(shouldAutoEndPreview(), "navigation flag clears after the teleport");
clearMapPreview();
assert(!isMapPreviewActive(), "clear() ends the active state");

// ============================================================
// Banner contract
// ============================================================
console.log("\n🗺 MapPreview banner");
__resetMapPreviewForTests();
let exits = 0;
showMapPreviewBanner("TOWNMapA", () => { exits++; });
const banner = fakeDoc.getElementById("map-preview-banner");
assert(banner !== null, "banner element exists after show");
assert(banner!.children[0].textContent.includes("TOWNMapA"), "banner label names the previewed map");
assert(banner!.children[1].textContent === "Exit preview", "banner has an Exit preview button");
banner!.children[1].click();
assertEqual(exits, 1, "Exit button fires the callback");
showMapPreviewBanner("TOWNMapB", () => { exits += 10; });
assert(fakeDoc.getElementById("map-preview-banner")!.children[0].textContent.includes("TOWNMapB"), "re-showing replaces the banner (new map)");
hideMapPreviewBanner();
assertEqual(fakeDoc.getElementById("map-preview-banner"), null, "hide removes the banner");
hideMapPreviewBanner();
assert(true, "hide is idempotent");

console.log(`\n${failed === 0 ? "✅" : "❌"} map-preview: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
