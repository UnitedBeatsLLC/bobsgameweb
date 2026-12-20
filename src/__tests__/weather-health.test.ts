/**
 * Tests for the art/weather/health cycle:
 *  - CombatComponent damage/heal/revive math (the health system's core)
 *  - WorldWeather pure helpers (particle targets, splash cadence,
 *    lightning delays, dim levels, the dashboard cycle)
 *  - DayNightTint.tintForTime keyframes + interpolation sanity
 * Run: npx tsx src/__tests__/weather-health.test.ts
 */
let passed = 0, failed = 0;
function assert(c: boolean, m: string) { if (c) { passed++; console.log(`  ✅ ${m}`); } else { failed++; console.error(`  ❌ ${m}`); } }
function assertEqual(a: unknown, e: unknown, m: string) { if (JSON.stringify(a) === JSON.stringify(e)) { passed++; console.log(`  ✅ ${m}`); } else { failed++; console.error(`  ❌ ${m} — exp ${JSON.stringify(e)}, got ${JSON.stringify(a)}`); } }

import { CombatComponent } from "../renderer/engine/ecs/components/CombatComponent";
import {
	weatherParticleTarget,
	splashInterval,
	lightningDelay,
	weatherDimAlpha,
	nextWeatherType,
	requestWeather,
	getWeatherRequest,
} from "../renderer/engine/graphics/WorldWeather";
import { tintForTime } from "../renderer/engine/graphics/DayNightTint";
import { NeuroComponent, deriveMood, NEURO_RATES } from "../renderer/engine/ecs/components/NeuroComponent";

// ============================================================
// CombatComponent — health math
// ============================================================
console.log("\n❤️ CombatComponent health math");
{
	const c = new CombatComponent(); // hp 100, def 5
	assertEqual(c.damage(15), 10, "damage applies def reduction (15 - 5 def = 10)");
	assertEqual(c.hp, 90, "hp drops by the applied amount");
	assertEqual(c.damage(3), 0, "weak hit fully blocked by def");
	assertEqual(c.hp, 90, "blocked hit changes nothing");
	assertEqual(c.damage(1000), 90, "lethal damage reports only the HP that was left");
	assertEqual(c.hp, 0, "hp clamps at 0");
	assert(c.isDead, "isDead at 0 hp");
	assertEqual(c.heal(30), 0, "healing a dead combatant without revive gains nothing yet");
	c.revive(0.5);
	assertEqual(c.hp, 50, "revive(0.5) restores half of maxHp");
	assert(!c.isDead, "not dead after revive");
	assertEqual(c.heal(30), 30, "heal applies fully when there is room");
	assertEqual(c.heal(999), 20, "heal clamps at maxHp");
	assertEqual(c.hp, 100, "hp back to full");
	assertEqual(c.heal(-5), 0, "negative heal is a no-op");
	assertEqual(c.damage(-5), 0, "negative damage is a no-op");
	const d = new CombatComponent();
	d.def = 0;
	assertEqual(d.damage(12.9), 12, "fractional damage floors");
}

// ============================================================
// WorldWeather helpers
// ============================================================
console.log("\n🌧 WorldWeather helpers");
assertEqual(weatherParticleTarget("clear", 1), 0, "clear has no particles");
assertEqual(weatherParticleTarget("rain", 1), 170, "rain at full intensity");
assertEqual(weatherParticleTarget("rain", 0.5), 85, "rain scales with intensity");
assertEqual(weatherParticleTarget("storm", 1), 260, "storm is heavier than rain");
assertEqual(weatherParticleTarget("snow", 1), 150, "snow at full intensity");
assertEqual(weatherParticleTarget("rain", 0), 0, "zero intensity -> zero particles");
assert(splashInterval("snow", 1) === Infinity, "no splashes in snow");
assert(splashInterval("rain", 1) < splashInterval("rain", 0.3), "heavier rain splashes faster");
{
	let ok = true;
	for (let i = 0; i < 200; i++) {
		const d = lightningDelay();
		if (d < 3.5 || d > 9.0) ok = false;
	}
	assert(ok, "lightning delay stays in [3.5, 9.0]s");
	assertEqual(lightningDelay(() => 0), 3.5, "lightning delay lower bound at rng=0");
	assertEqual(lightningDelay(() => 1), 9.0, "lightning delay upper bound at rng=1");
}
assert(weatherDimAlpha("storm") > weatherDimAlpha("rain"), "storm dims more than rain");
assert(weatherDimAlpha("rain") > weatherDimAlpha("clear"), "rain dims more than clear");
assertEqual(nextWeatherType("clear"), "rain", "cycle: clear -> rain");
assertEqual(nextWeatherType("rain"), "snow", "cycle: rain -> snow");
assertEqual(nextWeatherType("snow"), "storm", "cycle: snow -> storm");
assertEqual(nextWeatherType("storm"), "clear", "cycle wraps: storm -> clear");
{
	const v0 = getWeatherRequest().version;
	requestWeather("snow", 0.7);
	const r = getWeatherRequest();
	assertEqual(r.type, "snow", "weather request records the type");
	assertEqual(r.intensity, 0.7, "weather request records intensity");
	assertEqual(r.version, v0 + 1, "weather request bumps the version (WorldScene polls it)");
	requestWeather("rain", 5);
	assertEqual(getWeatherRequest().intensity, 1, "request intensity clamps to 1");
}

// ============================================================
// DayNightTint
// ============================================================
console.log("\n🌗 DayNightTint");
{
	const noon = tintForTime(0.5);
	assertEqual(noon.alpha, 0, "noon is untinted (alpha 0)");
	const midnight = tintForTime(0.0);
	assert(midnight.alpha >= 0.25, "midnight is the darkest grade");
	assertEqual(midnight.color, 0x0a1030, "midnight tint is deep blue");
	const dawn = tintForTime(0.27);
	assertEqual(dawn.color, 0xff9a3c, "dawn tint is warm orange");
	assert(dawn.alpha > 0 && dawn.alpha < midnight.alpha, "dawn is gentler than midnight");
	const dusk = tintForTime(0.76);
	assertEqual(dusk.color, 0xff6a2a, "dusk tint is burnt orange");
	const midMorning = tintForTime(0.31);
	assert(midMorning.alpha > 0 && midMorning.alpha < dawn.alpha, "morning fades dawn out");
	const wrapped = tintForTime(1.0);
	assertEqual(wrapped.alpha, midnight.alpha, "t=1 wraps to midnight");
	const negative = tintForTime(-0.5);
	assertEqual(negative.alpha, noon.alpha, "negative t wraps into the day");
	// Alpha never exceeds the night cap anywhere in the cycle.
	let maxAlpha = 0;
	for (let t = 0; t < 1; t += 0.01) maxAlpha = Math.max(maxAlpha, tintForTime(t).alpha);
	assert(maxAlpha <= 0.26, "tint stays subtle all day (max alpha 0.26)");
}

// ============================================================
// NeuroComponent — neurochemistry + mood
// ============================================================
console.log("\n🧪 NeuroComponent dynamics + mood");
{
	assert(NEURO_RATES.adrenaline > NEURO_RATES.dopamine, "adrenaline settles faster than dopamine");
	assert(NEURO_RATES.dopamine > NEURO_RATES.serotonin, "dopamine settles faster than serotonin (the stabilizer)");

	const n = new NeuroComponent();
	assertEqual(n.bump("adrenaline", 40), 40, "adrenaline bump applies");
	assertEqual(n.adrenaline, 75, "adrenaline at 75 after +40 from 35");
	assertEqual(n.bump("adrenaline", 100), 25, "bump clamps at 100");
	assertEqual(n.bump("serotonin", -100), -42, "bump clamps at 0 (serotonin 42 -> 0)");
	assertEqual(n.serotonin, 0, "serotonin floored at 0");

	// Decay shapes over 5 simulated seconds at full health.
	const m = new NeuroComponent();
	m.adrenaline = 90; m.dopamine = 90; m.serotonin = 90;
	for (let i = 0; i < 50; i++) m.update(0.1, 1);
	assert(m.adrenaline <= 55 && m.adrenaline >= 54, "adrenaline falls ~35 pts in 5s (fast decay)");
	assert(m.dopamine <= 84 && m.dopamine >= 82, "dopamine falls ~7 pts in 5s (mid-speed)");
	assert(m.serotonin <= 89 && m.serotonin >= 88, "serotonin falls ~1 pt in 5s (slow stabilizer)");

	// Hurt body stays braced: adrenaline won't settle to baseline at low HP.
	const hurt = new NeuroComponent();
	hurt.adrenaline = 20;
	for (let i = 0; i < 100; i++) hurt.update(0.1, 0);
	assert(hurt.adrenaline >= 54, "at 0 HP the adrenaline floor rises (~55) — braced");
	const healthy = new NeuroComponent();
	healthy.adrenaline = 20;
	for (let i = 0; i < 100; i++) healthy.update(0.1, 1);
	assertEqual(Math.round(healthy.adrenaline), 12, "at full HP adrenaline settles to baseline 12");

	// Mood table.
	assertEqual(deriveMood(90, 90, 10, 1).label, "Content", "high chemistry, calm -> Content");
	assertEqual(deriveMood(90, 90, 90, 1).label, "Elated", "high chemistry + high arousal -> Elated");
	assertEqual(deriveMood(50, 50, 95, 1).label, "Wired", "mid valence + very high adrenaline -> Wired");
	assertEqual(deriveMood(50, 50, 10, 1).label, "Steady", "all mid, calm -> Steady");
	assertEqual(deriveMood(35, 35, 90, 0.6).label, "Stressed", "low-mid valence + high arousal -> Stressed");
	assertEqual(deriveMood(35, 35, 10, 0.6).label, "Low", "low-mid valence, calm -> Low");
	assertEqual(deriveMood(10, 10, 95, 0.2).label, "Panicked", "bottom valence + high arousal -> Panicked");
	assertEqual(deriveMood(10, 10, 5, 0.2).label, "Miserable", "bottom valence, calm -> Miserable");
	const hurtMood = deriveMood(50, 50, 12, 0.1);
	const fullMood = deriveMood(50, 50, 12, 1);
	assert(hurtMood.valence < fullMood.valence, "low HP drags valence down (health feeds mood)");
	const mood = n.mood(1);
	assert(typeof mood.face === "string" && mood.face.length > 0, "mood carries a face glyph");
}

console.log(`\n${failed === 0 ? "✅" : "❌"} weather-health: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
