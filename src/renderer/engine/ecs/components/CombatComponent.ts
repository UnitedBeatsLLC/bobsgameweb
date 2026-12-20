import { Component } from '../Component';

export class CombatComponent extends Component {
    public readonly typeName = 'Combat';
    public hp: number = 100;
    public maxHp: number = 100;
    public atk: number = 10;
    public def: number = 5;
    public isPlayer: boolean = false;
    public level: number = 1;

    /** True when hp has reached zero. */
    public get isDead(): boolean {
        return this.hp <= 0;
    }

    /**
     * Apply incoming damage, reduced by def (never below 0 — a high-def
     * target can fully block a weak hit). hp clamps at 0.
     * Returns the HP actually lost.
     */
    public damage(amount: number): number {
        const incoming = Math.max(0, Math.floor(amount));
        const applied = Math.max(0, incoming - this.def);
        const lost = Math.min(this.hp, applied);
        this.hp -= lost;
        return lost;
    }

    /**
     * Restore HP, clamped at maxHp. Returns the HP actually gained
     * (0 when already full, when amount is not positive, or when dead —
     * the dead need revive(), not a heal).
     */
    public heal(amount: number): number {
        if (this.hp <= 0) return 0;
        const want = Math.max(0, Math.floor(amount));
        const gained = Math.min(this.maxHp - this.hp, want);
        this.hp += gained;
        return gained;
    }

    /** Bring a dead combatant back at a fraction of maxHp (min 1). */
    public revive(fraction: number): void {
        const f = Math.max(0, Math.min(1, fraction));
        this.hp = Math.max(1, Math.floor(this.maxHp * f));
    }
}
