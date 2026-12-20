import { Container, Graphics } from "pixi.js";

/**
 * WorldWeather — the live world's weather layer (rain / snow / storm),
 * owned by WorldScene and drawn over exterior maps.
 *
 * This replaces WorldScene's old inline 80-streak rain (rain only,
 * always on, no control) and bypasses the orphaned ECS WeatherRenderer
 * (WebGPU stub, never fed an entity). One self-contained layer:
 *
 *  - rain: slanted streaks + splash ripples where drops land
 *  - snow: drifting flakes with sway + accumulation stamps that build
 *    up on the ground while it snows and melt when it stops
 *  - storm: heavy rain + lightning (double-flash pattern, random timer)
 *  - mood dimming per type (rain/storm darken the scene slightly)
 *
 * Control is a module-level request (requestWeather) that WorldScene
 * polls — the same handoff pattern as MapPreview — so the dashboard,
 * scripts, or any scene can drive weather without holding a WorldScene
 * reference. Weather is presentation only; it never touches gameplay
 * state.
 */

export type WorldWeatherType = "clear" | "rain" | "snow" | "storm";

// ---------------------------------------------------------------------------
// Control handoff (dashboard / scripts -> WorldScene)
// ---------------------------------------------------------------------------

// The game's classic exterior look is rain — start there so exteriors
// look as they always did until someone drives the weather elsewhere.
let desiredType: WorldWeatherType = "rain";
let desiredIntensity = 0.8;
let requestVersion = 0;

export function requestWeather(type: WorldWeatherType, intensity = 1): void {
	desiredType = type;
	desiredIntensity = Math.max(0, Math.min(1, intensity));
	requestVersion++;
}

export function getWeatherRequest(): {
	type: WorldWeatherType;
	intensity: number;
	version: number;
} {
	return { type: desiredType, intensity: desiredIntensity, version: requestVersion };
}

/** The cycle the dashboard Weather card walks through. */
export const WEATHER_CYCLE: WorldWeatherType[] = ["clear", "rain", "snow", "storm"];

export function nextWeatherType(current: WorldWeatherType): WorldWeatherType {
	const i = WEATHER_CYCLE.indexOf(current);
	return WEATHER_CYCLE[(i + 1) % WEATHER_CYCLE.length];
}

// ---------------------------------------------------------------------------
// Pure helpers (unit-tested)
// ---------------------------------------------------------------------------

/** Live particle target for a type/intensity (0 for clear). */
export function weatherParticleTarget(type: WorldWeatherType, intensity: number): number {
	const i = Math.max(0, Math.min(1, intensity));
	switch (type) {
		case "rain":
			return Math.round(170 * i);
		case "storm":
			return Math.round(260 * i);
		case "snow":
			return Math.round(150 * i);
		default:
			return 0;
	}
}

/** Seconds between splash spawns while raining (faster = heavier rain). */
export function splashInterval(type: WorldWeatherType, intensity: number): number {
	if (type !== "rain" && type !== "storm") return Infinity;
	const i = Math.max(0.1, Math.min(1, intensity));
	return 0.09 / i;
}

/** Seconds until the next lightning flash (storm only). */
export function lightningDelay(rng: () => number = Math.random): number {
	return 3.5 + rng() * 5.5;
}

/** Scene dim (black overlay alpha) per type — the mood light. */
export function weatherDimAlpha(type: WorldWeatherType): number {
	switch (type) {
		case "rain":
			return 0.13;
		case "storm":
			return 0.24;
		case "snow":
			return 0.05;
		default:
			return 0;
	}
}

// ---------------------------------------------------------------------------
// The layer
// ---------------------------------------------------------------------------

interface Drop { x: number; y: number; speed: number; len: number }
interface Splash { x: number; y: number; r: number; alpha: number }
interface Flake { x: number; y: number; r: number; speed: number; phase: number }
interface Stamp { x: number; y: number; r: number; alpha: number }

const MAX_SNOW_STAMPS = 420;

export class WorldWeatherLayer {
	public readonly container = new Container();

	private g = new Graphics(); // per-frame particles
	private stampG = new Graphics(); // snow accumulation (redrawn on change)
	private dimG = new Graphics(); // mood dim
	private flashG = new Graphics(); // lightning flash

	private type: WorldWeatherType = "rain";
	private intensity = 0.8;
	private width = 1280;
	private height = 720;
	private time = 0;

	private drops: Drop[] = [];
	private splashes: Splash[] = [];
	private flakes: Flake[] = [];
	private stamps: Stamp[] = [];
	private splashTimer = 0;
	private stampTimer = 0;
	private stampsDirty = false;

	private lightningTimer = lightningDelay();
	private flashAlpha = 0;
	private secondFlashTimer = -1;

	constructor() {
		this.container.addChild(this.dimG, this.stampG, this.g, this.flashG);
		this.redrawStatics();
	}

	public setWeather(type: WorldWeatherType, intensity = 1): void {
		this.type = type;
		this.intensity = Math.max(0, Math.min(1, intensity));
		this.redrawStatics();
	}

	public getWeather(): { type: WorldWeatherType; intensity: number } {
		return { type: this.type, intensity: this.intensity };
	}

	public resize(width: number, height: number): void {
		this.width = width;
		this.height = height;
		this.redrawStatics();
	}

	private redrawStatics(): void {
		this.dimG.clear();
		const dim = weatherDimAlpha(this.type) * this.intensity;
		if (dim > 0) {
			this.dimG.rect(0, 0, this.width, this.height).fill({ color: 0x0a1224, alpha: dim });
		}
		this.flashG.clear();
		this.flashG.rect(0, 0, this.width, this.height).fill({ color: 0xf4f7ff, alpha: this.flashAlpha });
	}

	private redrawStamps(): void {
		this.stampG.clear();
		for (const s of this.stamps) {
			this.stampG.circle(s.x, s.y, s.r).fill({ color: 0xffffff, alpha: s.alpha });
		}
		this.stampsDirty = false;
	}

	public update(dt: number): void {
		if (dt <= 0) return;
		this.time += dt;
		const w = this.width;
		const h = this.height;
		const target = weatherParticleTarget(this.type, this.intensity);
		const isRain = this.type === "rain" || this.type === "storm";
		const isSnow = this.type === "snow";

		// --- rain drops -------------------------------------------------
		if (isRain) {
			while (this.drops.length < target) {
				this.drops.push({
					x: Math.random() * (w + 80),
					y: Math.random() * -h,
					speed: 620 + Math.random() * 320,
					len: 9 + Math.random() * 7,
				});
			}
			if (this.drops.length > target) this.drops.length = target;
		} else {
			this.drops.length = 0;
		}

		// --- snow flakes ------------------------------------------------
		if (isSnow) {
			while (this.flakes.length < target) {
				this.flakes.push({
					x: Math.random() * w,
					y: Math.random() * -h,
					r: 1 + Math.random() * 2.2,
					speed: 26 + Math.random() * 42,
					phase: Math.random() * Math.PI * 2,
				});
			}
			if (this.flakes.length > target) this.flakes.length = target;
		} else {
			this.flakes.length = 0;
		}

		// --- splashes ---------------------------------------------------
		if (isRain) {
			this.splashTimer -= dt;
			const interval = splashInterval(this.type, this.intensity);
			if (this.splashTimer <= 0) {
				this.splashTimer = interval;
				this.splashes.push({
					x: Math.random() * w,
					y: h * 0.3 + Math.random() * h * 0.7,
					r: 1,
					alpha: 0.5,
				});
			}
		}

		// --- snow accumulation ------------------------------------------
		if (isSnow) {
			this.stampTimer -= dt;
			if (this.stampTimer <= 0 && this.stamps.length < MAX_SNOW_STAMPS) {
				this.stampTimer = 0.08;
				this.stamps.push({
					x: Math.random() * w,
					y: Math.random() * h,
					r: 1 + Math.random() * 2.4,
					alpha: 0.05 + Math.random() * 0.09,
				});
				this.stampsDirty = true;
			}
		} else if (this.stamps.length > 0) {
			// Melt: fade the ground cover out once it stops snowing.
			let changed = false;
			for (const s of this.stamps) {
				s.alpha -= dt * 0.02;
				if (s.alpha > 0) changed = true;
			}
			this.stamps = this.stamps.filter((s) => s.alpha > 0.005);
			if (changed || this.stamps.length === 0) this.stampsDirty = true;
		}
		if (this.stampsDirty) this.redrawStamps();

		// --- lightning (storm) -------------------------------------------
		if (this.type === "storm") {
			this.lightningTimer -= dt;
			if (this.lightningTimer <= 0) {
				this.flashAlpha = 0.55;
				this.lightningTimer = lightningDelay();
				if (Math.random() < 0.45) this.secondFlashTimer = 0.13;
			}
		}
		if (this.secondFlashTimer > 0) {
			this.secondFlashTimer -= dt;
			if (this.secondFlashTimer <= 0) this.flashAlpha = Math.max(this.flashAlpha, 0.35);
		}
		if (this.flashAlpha > 0) {
			this.flashAlpha = Math.max(0, this.flashAlpha - dt * 2.6);
			this.flashG.clear();
			if (this.flashAlpha > 0) {
				this.flashG.rect(0, 0, w, h).fill({ color: 0xf4f7ff, alpha: this.flashAlpha });
			}
		}

		// --- draw particles ----------------------------------------------
		const g = this.g;
		g.clear();
		const windX = this.type === "storm" ? -120 : -45;
		for (const d of this.drops) {
			d.y += d.speed * dt;
			d.x += windX * dt;
			if (d.y > h) {
				d.y = -12;
				d.x = Math.random() * (w + 80);
			}
			if (d.x < -20) d.x = w + 10;
			g.moveTo(d.x, d.y);
			g.lineTo(d.x - 1.5, d.y + d.len);
			g.stroke({ color: 0x9db8dd, width: 1, alpha: 0.45 });
		}
		for (let i = this.splashes.length - 1; i >= 0; i--) {
			const s = this.splashes[i];
			s.r += dt * 14;
			s.alpha -= dt * 1.5;
			if (s.alpha <= 0) {
				this.splashes.splice(i, 1);
				continue;
			}
			g.ellipse(s.x, s.y, s.r, s.r * 0.38).stroke({ color: 0xaFC4e8, width: 1, alpha: s.alpha });
		}
		for (const f of this.flakes) {
			f.y += f.speed * dt;
			f.x += Math.sin(this.time * 1.4 + f.phase) * 22 * dt - 6 * dt;
			if (f.y > h + 4) {
				f.y = -4;
				f.x = Math.random() * w;
			}
			if (f.x < -4) f.x = w + 4;
			g.circle(f.x, f.y, f.r).fill({ color: 0xffffff, alpha: 0.85 });
		}
	}

	public destroy(): void {
		this.container.destroy({ children: true });
	}
}
