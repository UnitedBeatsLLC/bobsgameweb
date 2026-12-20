import { Container } from "pixi.js";
import { Scene, type SceneConfig } from "../state/Scene";
import { StateManager } from "../state/StateManager";
import { SceneTransition } from "../state/SceneTransition";
import { InputManager } from "../input/InputManager";
import { MapPreviewPicker } from "../editor/MapPreviewPicker";
import { requestMapPreview } from "../engine/map/MapPreview";

/**
 * MapPreviewScene — hosts the Map Preview picker panel over the game,
 * mirroring CutsceneEditorScene's hosting pattern.
 *
 * Visit flow: the picker records the chosen map in the MapPreview
 * module, this scene pops itself back to the dashboard, and then a
 * fresh WorldScene is pushed exactly the way the dashboard's own
 * "World" entry does it (MainMenuScene.openWorld) — the dashboard
 * REPLACED the old WorldScene when it opened, so there is no world
 * underneath to resume. The new WorldScene consumes the request at
 * the end of create() and teleports the player through changeMap.
 * Close / ESC just pops back to the dashboard.
 */
export class MapPreviewScene extends Scene {
	private mountDiv: HTMLDivElement | null = null;
	private picker: MapPreviewPicker | null = null;
	private dummyContainer = new Container();

	private onCloseEvent = (): void => {
		void StateManager.pop();
	};

	private onVisit = (mapName: string): void => {
		requestMapPreview(mapName);
		void (async () => {
			await StateManager.pop(); // this picker -> dashboard current
			const { WorldScene } = await import("./WorldScene");
			SceneTransition.pushWithFade(
				this.app,
				new WorldScene({
					name: "world",
					app: this.app,
					camera: this.camera ?? undefined,
				}),
			);
		})();
	};

	constructor(config: SceneConfig) {
		super(config);
	}

	public async create(): Promise<void> {
		const mount = document.createElement("div");
		mount.id = "map-preview-mount";
		mount.style.cssText =
			"position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);z-index:1000;";
		document.body.appendChild(mount);
		this.mountDiv = mount;

		this.picker = new MapPreviewPicker(mount);
		this.picker.onVisit = this.onVisit;

		document.addEventListener("close-map-preview", this.onCloseEvent);
		// The scene's own Pixi container stays empty; the panel is DOM.
		this.container.addChild(this.dummyContainer);
	}

	protected onUpdate(_dt: number): void {
		if (InputManager.isCancelPressed()) {
			void StateManager.pop();
		}
	}

	protected async destroy(): Promise<void> {
		document.removeEventListener("close-map-preview", this.onCloseEvent);
		if (this.picker) {
			this.picker.destroy();
			this.picker = null;
		}
		if (this.mountDiv) {
			this.mountDiv.remove();
			this.mountDiv = null;
		}
	}
}
