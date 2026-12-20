import { Graphics } from "pixi.js";

/**
 * DayNightTint — a slow time-of-day color grade over exterior maps.
 *
 * Part of the pixel-art presentation pass: instead of touching the
 * game's art files, the engine grades the rendered scene — dawn warms
 * it, noon leaves it alone, dusk burns orange, night cools it blue and
 * dark. The cycle is deliberately subtle (max alpha 0.26) and slow
 * (a full day is five minutes) so it reads as atmosphere, not a filter
 * demo. tintForTime() is a pure function and unit-tested.
 */

export interface TintSample {
	color: number;
	alpha: number;
}

interface Keyframe extends TintSample {
	t: number;
}

// t is the day fraction: 0.00 = midnight, 0.25 = 06:00, 0.50 = noon,
// 0.75 = 18:00. Colors are overlay tints; alpha 0 = untouched art.
const KEYFRAMES: Keyframe[] = [
	{ t: 0.0, color: 0x0a1030, alpha: 0.26 }, // midnight
	{ t: 0.2, color: 0x0a1030, alpha: 0.24 }, // pre-dawn
	{ t: 0.27, color: 0xff9a3c, alpha: 0.13 }, // dawn
	{ t: 0.34, color: 0x000000, alpha: 0.0 }, // morning, clear
	{ t: 0.68, color: 0x000000, alpha: 0.0 }, // afternoon, clear
	{ t: 0.76, color: 0xff6a2a, alpha: 0.15 }, // dusk
	{ t: 0.84, color: 0x0a1030, alpha: 0.25 }, // nightfall
	{ t: 1.0, color: 0x0a1030, alpha: 0.26 }, // midnight again
];

function lerp(a: number, b: number, f: number): number {
	return a + (b - a) * f;
}

function lerpColor(a: number, b: number, f: number): number {
	const ar = (a >> 16) & 0xff, ag = (a >> 8) & 0xff, ab = a & 0xff;
	const br = (b >> 16) & 0xff, bg = (b >> 8) & 0xff, bb = b & 0xff;
	return (
		(Math.round(lerp(ar, br, f)) << 16) |
		(Math.round(lerp(ag, bg, f)) << 8) |
		Math.round(lerp(ab, bb, f))
	);
}

/** The tint for a day fraction in [0, 1). Pure. */
export function tintForTime(t: number): TintSample {
	const tt = ((t % 1) + 1) % 1;
	for (let i = 0; i < KEYFRAMES.length - 1; i++) {
		const a = KEYFRAMES[i];
		const b = KEYFRAMES[i + 1];
		if (tt >= a.t && tt <= b.t) {
			const f = b.t === a.t ? 0 : (tt - a.t) / (b.t - a.t);
			return { color: lerpColor(a.color, b.color, f), alpha: lerp(a.alpha, b.alpha, f) };
		}
	}
	const last = KEYFRAMES[KEYFRAMES.length - 1];
	return { color: last.color, alpha: last.alpha };
}

/** Seconds in one full in-game day. */
export const DAY_LENGTH_SECONDS = 300;

/** The tint layer: one fullscreen Graphics, updated from the game loop. */
export class DayNightTint {
	public readonly graphics = new Graphics();

	private width: number;
	private height: number;
	/** Day fraction; starts mid-morning so first impressions are clear. */
	private timeOfDay = 0.36;
	private lastColor = -1;
	private lastAlpha = -1;

	constructor(width: number, height: number) {
		this.width = width;
		this.height = height;
		this.redraw(true);
	}

	public resize(width: number, height: number): void {
		this.width = width;
		this.height = height;
		this.redraw(true);
	}

	public update(dt: number): void {
		this.timeOfDay = (this.timeOfDay + dt / DAY_LENGTH_SECONDS) % 1;
		this.redraw(false);
	}

	private redraw(force: boolean): void {
		const { color, alpha } = tintForTime(this.timeOfDay);
		// Repaint only when the visible result actually changed.
		if (!force && color === this.lastColor && Math.abs(alpha - this.lastAlpha) < 0.004) {
			return;
		}
		this.lastColor = color;
		this.lastAlpha = alpha;
		this.graphics.clear();
		if (alpha > 0.003) {
			this.graphics.rect(0, 0, this.width, this.height).fill({ color, alpha });
		}
	}

	public destroy(): void {
		this.graphics.destroy();
	}
}
