import { Component } from '../Component';

/**
 * NeuroComponent — the player's neurochemistry: three tracked meters
 * with deliberately different dynamics, plus a derived MOOD.
 *
 *  - ADRENALINE: spikes fast (damage, battle, shocks), decays fast.
 *    Baseline 12, approach ~7/s. Pain raises its floor: while HP is
 *    low the body stays braced.
 *  - DOPAMINE: reward-driven (gold, wins, heals), mid-speed settle
 *    toward baseline 50 at ~1.4/s.
 *  - SEROTONIN: the stabilizer. Moves very slowly (~0.22/s) toward
 *    baseline 50, so changes to it feel lasting; it is the largest
 *    single weight in the mood's valence.
 *
 * MOOD is derived, never stored: a valence (how good things feel) from
 * serotonin + dopamine + health, and an arousal (how activated) from
 * adrenaline + dopamine. The label/face table lives in deriveMood(),
 * a pure function, so the HUD, scripts, and tests all read the same
 * mood from the same numbers.
 */

export type NeuroMeter = 'serotonin' | 'dopamine' | 'adrenaline';

export interface MoodState {
    label: string;
    face: string;
    valence: number; // 0..100
    arousal: number; // 0..100
}

export const NEURO_BASELINES: Record<NeuroMeter, number> = {
    serotonin: 50,
    dopamine: 50,
    adrenaline: 12,
};

/** Approach rates (points per second) toward baseline. */
export const NEURO_RATES: Record<NeuroMeter, number> = {
    serotonin: 0.22,
    dopamine: 1.4,
    adrenaline: 7,
};

function clamp100(v: number): number {
    return Math.max(0, Math.min(100, v));
}

function approach(current: number, target: number, maxStep: number): number {
    if (current < target) return Math.min(target, current + maxStep);
    if (current > target) return Math.max(target, current - maxStep);
    return current;
}

/**
 * The mood table. Pure: same meters + health in, same mood out.
 * Extreme adrenaline (>60) drags valence — being wired feels worse
 * than the raw chemistry suggests.
 */
export function deriveMood(
    serotonin: number,
    dopamine: number,
    adrenaline: number,
    hpFraction: number,
): MoodState {
    const hpPct = clamp100(hpFraction * 100);
    const drag = Math.max(0, adrenaline - 60) * 0.25;
    const valence = clamp100(0.45 * serotonin + 0.35 * dopamine + 0.2 * hpPct - drag);
    const arousal = clamp100(0.7 * adrenaline + 0.3 * dopamine);

    let label: string;
    let face: string;
    if (valence >= 62) {
        if (arousal >= 58) { label = 'Elated'; face = '(^o^)'; }
        else { label = 'Content'; face = '(-‿-)'; }
    } else if (valence >= 45) {
        if (arousal >= 62) { label = 'Wired'; face = '(O_O)'; }
        else { label = 'Steady'; face = '(-_-)'; }
    } else if (valence >= 30) {
        if (arousal >= 62) { label = 'Stressed'; face = '(>_<)'; }
        else { label = 'Low'; face = '(._.)'; }
    } else {
        if (arousal >= 62) { label = 'Panicked'; face = '(@_@)'; }
        else { label = 'Miserable'; face = '(T_T)'; }
    }
    return { label, face, valence, arousal };
}

export class NeuroComponent extends Component {
    public readonly typeName = 'Neuro';

    public serotonin = 42;
    public dopamine = 55;
    public adrenaline = 35;

    /** Raise or lower one meter (clamped 0..100). Returns the applied delta. */
    public bump(meter: NeuroMeter, amount: number): number {
        const before = this[meter];
        this[meter] = clamp100(before + amount);
        return this[meter] - before;
    }

    /** The derived mood right now, given the player's HP fraction. */
    public mood(hpFraction: number): MoodState {
        return deriveMood(this.serotonin, this.dopamine, this.adrenaline, hpFraction);
    }

    /**
     * Advance the dynamics. hpFraction couples health in: below 35% HP
     * the adrenaline baseline rises (the body stays braced for danger).
     */
    public update(dt: number, hpFraction: number): void {
        if (dt <= 0) return;
        let adrenalineBaseline = NEURO_BASELINES.adrenaline;
        if (hpFraction < 0.35) {
            const brace = ((0.35 - hpFraction) / 0.35) * 55;
            adrenalineBaseline = Math.max(adrenalineBaseline, brace);
        }
        this.serotonin = approach(this.serotonin, NEURO_BASELINES.serotonin, NEURO_RATES.serotonin * dt);
        this.dopamine = approach(this.dopamine, NEURO_BASELINES.dopamine, NEURO_RATES.dopamine * dt);
        this.adrenaline = approach(this.adrenaline, adrenalineBaseline, NEURO_RATES.adrenaline * dt);
    }
}
