import { LegacyMapLoader } from "../engine/map/LegacyMapLoader";

/**
 * MapPreviewPicker — the Preview Room's map chooser (pure DOM, hosted by
 * MapPreviewScene the same way the other DOM editors are hosted).
 *
 * Lists every real map in the game's manifest (the same 280-map index
 * WorldScene loads rooms from), with dimensions and indoor/outdoor from
 * the manifest metadata. Clicking a map calls onVisit — the scene then
 * hands the request to the world, which teleports the player through
 * the real changeMap() door transition. Nothing here fakes a room: if
 * the manifest can't load, the panel says so and lists nothing.
 */
export class MapPreviewPicker {
	public onVisit: ((mapName: string) => void) | null = null;

	private root: HTMLDivElement;
	private listEl: HTMLDivElement;
	private countEl: HTMLDivElement;
	private searchEl: HTMLInputElement;
	private names: string[] = [];
	private destroyed = false;

	constructor(mount: HTMLDivElement) {
		this.root = document.createElement("div");
		this.root.style.cssText =
			"width:min(680px,94vw);max-height:86vh;display:flex;flex-direction:column;" +
			"background:#0d0d1d;border:1px solid #4af;border-radius:10px;color:#dff;" +
			"font:13px monospace;padding:14px;box-shadow:0 8px 40px rgba(0,0,0,0.6)";

		const header = document.createElement("div");
		header.style.cssText = "display:flex;align-items:center;gap:10px;margin-bottom:8px";
		const title = document.createElement("div");
		title.textContent = "🗺 MAP PREVIEW — visit any room";
		title.style.cssText = "font-size:15px;font-weight:bold;color:#fff;flex:1";
		const closeBtn = document.createElement("button");
		closeBtn.textContent = "✕ Close";
		closeBtn.style.cssText = this.btnCss();
		closeBtn.addEventListener("click", () => {
			document.dispatchEvent(new CustomEvent("close-map-preview"));
		});
		header.appendChild(title);
		header.appendChild(closeBtn);
		this.root.appendChild(header);

		const help = document.createElement("div");
		help.style.cssText = "color:#9ab;margin-bottom:8px";
		help.textContent =
			"Pick a map to step into it live, through the same door transition the game uses. " +
			"An exit banner at the top of the screen brings you back to where you were; walking through a door ends the preview.";
		this.root.appendChild(help);

		this.searchEl = document.createElement("input");
		this.searchEl.type = "text";
		this.searchEl.placeholder = "Filter maps…";
		this.searchEl.style.cssText =
			"background:#111;border:1px solid #356;color:#dff;border-radius:6px;padding:6px 8px;margin-bottom:8px;font:13px monospace";
		this.searchEl.addEventListener("input", () => this.renderList());
		this.root.appendChild(this.searchEl);

		this.countEl = document.createElement("div");
		this.countEl.style.cssText = "color:#9ab;margin-bottom:6px";
		this.countEl.textContent = "Loading maps…";
		this.root.appendChild(this.countEl);

		this.listEl = document.createElement("div");
		this.listEl.style.cssText =
			"overflow-y:auto;display:flex;flex-direction:column;gap:2px;min-height:120px";
		this.root.appendChild(this.listEl);

		mount.appendChild(this.root);
		void this.load();
	}

	private btnCss(): string {
		return "background:#123;border:1px solid #4af;color:#dff;border-radius:6px;padding:4px 10px;cursor:pointer;font:12px monospace";
	}

	private async load(): Promise<void> {
		try {
			await LegacyMapLoader.ensureManifestLoaded();
			this.names = LegacyMapLoader.getAllMapNames().slice().sort();
		} catch {
			this.names = [];
		}
		if (this.destroyed) return;
		if (this.names.length === 0) {
			this.countEl.textContent =
				"Map manifest could not be loaded — no maps available to preview.";
			return;
		}
		this.renderList();
	}

	private renderList(): void {
		const q = this.searchEl.value.trim().toLowerCase();
		const shown = q
			? this.names.filter((n) => n.toLowerCase().includes(q))
			: this.names;
		this.countEl.textContent = `${shown.length} of ${this.names.length} maps`;
		this.listEl.replaceChildren();
		for (const name of shown) {
			const meta = LegacyMapLoader.getMetadata(name);
			const row = document.createElement("button");
			row.style.cssText =
				"display:flex;justify-content:space-between;gap:10px;text-align:left;" +
				"background:#111;border:1px solid #234;color:#dff;border-radius:6px;" +
				"padding:6px 10px;cursor:pointer;font:12px monospace";
			const nameEl = document.createElement("span");
			nameEl.textContent = name;
			const metaEl = document.createElement("span");
			metaEl.style.color = "#9ab";
			metaEl.textContent = meta
				? `${meta.width}×${meta.height} · ${meta.isOutside ? "outside" : "inside"}`
				: "";
			row.appendChild(nameEl);
			row.appendChild(metaEl);
			row.addEventListener("click", () => {
				if (this.onVisit) this.onVisit(name);
			});
			this.listEl.appendChild(row);
		}
	}

	public destroy(): void {
		this.destroyed = true;
		this.root.remove();
	}
}
