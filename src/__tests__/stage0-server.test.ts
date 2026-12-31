/**
 * Wrapper: runs the Stage 0 server acceptance suite
 * (server/__tests__/stage0.test.mjs — accounts, all three auth
 * methods, houses, op log, cross-account isolation) as part of the
 * main gate. Run: npx tsx src/__tests__/stage0-server.test.ts
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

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

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
console.log("\n🏠 Stage 0 server suite (subprocess)");
const run = spawnSync(process.execPath, ["server/__tests__/stage0.test.mjs"], {
	cwd: repoRoot,
	encoding: "utf-8",
	timeout: 120_000,
});
if (run.stdout) process.stdout.write(run.stdout);
if (run.status !== 0 && run.stderr) process.stderr.write(run.stderr);
assert(run.status === 0, "stage0 server suite exits 0");
assert(
	/STAGE0 TOTAL: \d+ passed, 0 failed/.test(run.stdout || ""),
	"stage0 server suite reports all-pass",
);

console.log(`\n  TOTAL: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
