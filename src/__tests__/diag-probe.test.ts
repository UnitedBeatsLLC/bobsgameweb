/**
 * Tests for the /diag/ M1 pixel probe's pure helpers (DiagProbe.ts).
 * Run: npx tsx src/__tests__/diag-probe.test.ts
 */
import {
	isDiagMode,
	classifyPixel,
	describeElement,
	censusLine,
	samplePoints,
} from "../renderer/diag/DiagProbe";

let passed = 0,
	failed = 0;
function assert(c: boolean, m: string) {
	if (c) {
		passed++;
		console.log(`  ✅ ${m}`);
	} else {
		failed++;
		console.error(`  ❌ ${m}`);
	}
}
function assertEqual(a: unknown, e: unknown, m: string) {
	if (JSON.stringify(a) === JSON.stringify(e)) {
		passed++;
		console.log(`  ✅ ${m}`);
	} else {
		failed++;
		console.error(
			`  ❌ ${m} — exp ${JSON.stringify(e)}, got ${JSON.stringify(a)}`,
		);
	}
}

console.log("\n🔍 DiagProbe mode gate");
assert(isDiagMode("/diag/", ""), "path /diag/ enables diag mode");
assert(isDiagMode("/diag/index.html", ""), "nested /diag path enables diag mode");
assert(isDiagMode("/play/", "?diag=1"), "?diag=1 enables diag mode");
assert(!isDiagMode("/play/", ""), "plain /play/ is not diag mode");
assert(!isDiagMode("/", ""), "landing is not diag mode");
assert(!isDiagMode("/play/", "?foo=bar"), "unrelated query is not diag mode");

console.log("\n🎨 Pixel classification");
assertEqual(classifyPixel(255, 255, 255, 255), "WHITE", "pure white is WHITE");
assertEqual(classifyPixel(252, 251, 255, 255), "WHITE", "near-white (>=250) is WHITE");
assertEqual(classifyPixel(0, 0, 0, 255), "BLACK", "pure black is BLACK");
assertEqual(
	classifyPixel(120, 40, 200, 255),
	"rgb(120,40,200,a=255)",
	"other colors report their rgb",
);

console.log("\n🧭 Sample grid");
{
	const pts = samplePoints({ left: 0, top: 0, width: 1280, height: 720 });
	assertEqual(pts.length, 9, "grid samples 9 points");
	assert(
		pts.every((p) => p.x >= 1080 && p.x <= 1280),
		"all points sit in the top-right footprint (x within 200px of the right edge)",
	);
	assert(
		pts.every((p) => p.y >= 28 && p.y <= 124),
		"all points sit within the rectangle's vertical band",
	);
	const shifted = samplePoints({ left: 100, top: 50, width: 800, height: 600 });
	assertEqual(shifted[0], { x: 864, y: 78 }, "grid follows the canvas rect origin");
}

console.log("\n🏷️ Element description");
{
	const canvas = { tagName: "CANVAS", id: "", className: "" } as unknown as Element;
	assertEqual(describeElement(null, canvas), "none", "no element reads 'none'");
	assertEqual(describeElement(canvas, canvas), "MAIN-CANVAS", "the app canvas reads MAIN-CANVAS");
	const otherCanvas = {
		tagName: "CANVAS",
		id: "minimap",
		className: "",
	} as unknown as Element;
	assertEqual(
		describeElement(otherCanvas, canvas),
		"OTHER-CANVAS#minimap",
		"a different canvas reads OTHER-CANVAS, never MAIN-CANVAS",
	);
	const div = {
		tagName: "DIV",
		id: "construction-banner",
		className: "stripe thick",
	} as unknown as Element;
	assertEqual(
		describeElement(div, canvas),
		"DIV#construction-banner.stripe.thick",
		"other elements report tag, id and classes",
	);
}

console.log("\n📋 Census line");
{
	const el = {
		tagName: "CANVAS",
		id: "game",
		getBoundingClientRect: () => ({ left: 10.4, top: 20.6, width: 300.2, height: 199.8 }),
	} as unknown as Element;
	assertEqual(
		censusLine(el, 0, true),
		"CANVAS[0]#game=MAIN at 10,21 size 300x200",
		"census reports tag, index, id, MAIN marker, rounded rect",
	);
	assertEqual(
		censusLine(el, 1, false),
		"CANVAS[1]#game at 10,21 size 300x200",
		"non-main census has no =MAIN marker",
	);
}

console.log(`\n  TOTAL: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
