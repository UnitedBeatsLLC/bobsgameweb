/**
 * AccountScene — Stage 0 sign-in + house surface.
 *
 * R1 (Robert, Dec 20, 2026): all three sign-in methods — username +
 * password, email magic link, and Google — presented together, with
 * the server's own words shown when a method isn't configured yet
 * (the API answers an honest 503; this scene displays it, never a
 * fake success). On first sign-in the browser's legacy profileId is
 * claimed to the account (one-time, server-enforced), and the
 * player's persistent house (GENERIC1 template, R3) can be created
 * and read back — the Stage 0 proof that the account owns a cloud
 * place (R5).
 */
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import { Scene, type SceneConfig } from "../state/Scene";
import { SceneTransition } from "../state/SceneTransition";
import { InputManager, Key } from "../input/InputManager";
import { Button } from "../ui/Button";
import { TextInput } from "../ui/TextInput";
import { ToastManager } from "../ui/ToastManager";
import {
	AccountError,
	type AccountInfo,
	type HouseDoc,
	claimLegacyProfile,
	createHouse,
	getHouse,
	googleStartUrl,
	login,
	logout,
	me,
	myHouses,
	register,
	requestMagicLink,
} from "../data/AccountClient";

export interface AccountSceneConfig extends SceneConfig {
	onBack?: () => void;
}

const TITLE_STYLE = new TextStyle({ fontFamily: "Arial, sans-serif", fontSize: 34, fill: 0xffffff, fontWeight: "bold" });
const LABEL_STYLE = new TextStyle({ fontFamily: "Arial, sans-serif", fontSize: 17, fill: 0xcccccc });
const STATUS_STYLE = new TextStyle({ fontFamily: "Arial, sans-serif", fontSize: 19, fill: 0x7dff9a });
const MSG_STYLE = new TextStyle({ fontFamily: "Arial, sans-serif", fontSize: 15, fill: 0xffcc66, wordWrap: true, wordWrapWidth: 560 });

export class AccountScene extends Scene<AccountSceneConfig> {
	private sceneConfig: AccountSceneConfig;
	private root!: Container;
	private statusText!: Text;
	private messageText!: Text;
	private signedOutBlock!: Container;
	private signedInBlock!: Container;
	private houseText!: Text;
	private usernameInput!: TextInput;
	private passwordInput!: TextInput;
	private emailInput!: TextInput;
	private account: AccountInfo | null = null;
	private house: HouseDoc | null = null;
	private busy = false;

	constructor(config: AccountSceneConfig) {
		super(config);
		this.sceneConfig = config;
	}

	public create(): void {
		const w = this.app.screen.width;
		const h = this.app.screen.height;
		const bg = new Graphics();
		bg.rect(0, 0, w, h).fill({ color: 0x0b0b14 });
		this.container.addChild(bg);

		this.root = new Container();
		this.container.addChild(this.root);
		const cx = Math.max(24, w / 2 - 300);

		const title = new Text({ text: "Account & My House", style: TITLE_STYLE });
		title.position.set(cx, 36);
		this.root.addChild(title);

		this.statusText = new Text({ text: "Checking your session…", style: STATUS_STYLE });
		this.statusText.position.set(cx, 92);
		this.root.addChild(this.statusText);

		this.messageText = new Text({ text: "", style: MSG_STYLE });
		this.messageText.position.set(cx, h - 84);
		this.root.addChild(this.messageText);

		this.buildSignedOutBlock(cx);
		this.buildSignedInBlock(cx);

		const back = new Button("← Back", { width: 110, height: 40 });
		back.setPosition(20, 20);
		back.onClick(() => this.goBack());
		this.root.addChild(back.container);

		void this.refresh();
	}

	private buildSignedOutBlock(cx: number): void {
		const block = new Container();
		this.signedOutBlock = block;
		let y = 140;
		const label = (text: string) => {
			const t = new Text({ text, style: LABEL_STYLE });
			t.position.set(cx, y);
			block.addChild(t);
			y += 26;
		};
		const input = (placeholder: string, password = false) => {
			const inp = new TextInput(placeholder, { width: 340, height: 42, password });
			inp.setPosition(cx, y);
			block.addChild(inp.container);
			y += 56;
			return inp;
		};
		label("Username");
		this.usernameInput = input("your username");
		label("Password");
		this.passwordInput = input("your password", true);
		const signIn = new Button("Sign In", { width: 160, height: 44 });
		signIn.setPosition(cx, y);
		signIn.onClick(() => void this.doLogin());
		block.addChild(signIn.container);
		const create = new Button("Create Account", { width: 190, height: 44 });
		create.setPosition(cx + 176, y);
		create.onClick(() => void this.doRegister());
		block.addChild(create.container);
		y += 76;
		label("…or sign in with an email link");
		this.emailInput = input("you@example.com");
		const magic = new Button("Email Me a Sign-In Link", { width: 250, height: 44 });
		magic.setPosition(cx, y);
		magic.onClick(() => void this.doMagic());
		block.addChild(magic.container);
		y += 76;
		label("…or use your Google account");
		const google = new Button("Continue with Google", { width: 250, height: 44 });
		google.setPosition(cx, y);
		google.onClick(() => {
			window.open(googleStartUrl(), "_blank", "noopener");
			this.say("Google sign-in opened in a new tab. If the server says it isn't configured yet, that's the honest answer — it needs Google credentials on the server first.");
		});
		block.addChild(google.container);
		this.root.addChild(block);
	}

	private buildSignedInBlock(cx: number): void {
		const block = new Container();
		this.signedInBlock = block;
		this.houseText = new Text({ text: "", style: LABEL_STYLE });
		this.houseText.position.set(cx, 150);
		block.addChild(this.houseText);
		const create = new Button("Create / Load My House", { width: 260, height: 46 });
		create.setPosition(cx, 196);
		create.onClick(() => void this.doHouse());
		block.addChild(create.container);
		const out = new Button("Sign Out", { width: 140, height: 44 });
		out.setPosition(cx, 262);
		out.onClick(() => void this.doLogout());
		block.addChild(out.container);
		block.visible = false;
		this.root.addChild(block);
	}

	private say(msg: string): void {
		this.messageText.text = msg;
	}

	private async refresh(): Promise<void> {
		this.account = await me();
		if (this.account) {
			this.statusText.text = `Signed in as ${this.account.displayName}${this.account.username ? ` (@${this.account.username})` : ""}${this.account.email ? ` · ${this.account.email}` : ""}`;
			this.signedOutBlock.visible = false;
			this.signedInBlock.visible = true;
			await this.loadHouseLine();
		} else {
			this.statusText.text = "You are not signed in. Guests can play as always — an account adds your persistent house.";
			this.signedOutBlock.visible = true;
			this.signedInBlock.visible = false;
		}
	}

	private async loadHouseLine(): Promise<void> {
		try {
			const houses = await myHouses();
			if (houses.length > 0) {
				const h = houses[0];
				this.houseText.text = `Your house: "${h.name || "My House"}" (${h.templateId}) · revision ${h.revision} · you are ${h.role}`;
			} else {
				this.houseText.text = "You don't have a house yet. Create one — it lives in the cloud, tied to your account.";
			}
		} catch {
			this.houseText.text = "House status unavailable right now.";
		}
	}

	private async afterSignIn(): Promise<void> {
		// One-time bridge: claim this browser's legacy profile to the account.
		try {
			const claim = await claimLegacyProfile();
			if (!claim.alreadyMine) {
				ToastManager.showInfo("Your browser profile is now claimed by your account.");
			}
		} catch (e) {
			if (e instanceof AccountError && e.status === 409) {
				this.say("This browser's profile was already claimed by a different account, so it stays with that account.");
			}
		}
		await this.refresh();
	}

	private async doLogin(): Promise<void> {
		if (this.busy) return;
		this.busy = true;
		try {
			await login(this.usernameInput.value.trim(), this.passwordInput.value);
			this.say("");
			await this.afterSignIn();
		} catch (e) {
			this.say(e instanceof AccountError ? e.message : "Sign-in failed.");
		} finally {
			this.busy = false;
		}
	}

	private async doRegister(): Promise<void> {
		if (this.busy) return;
		this.busy = true;
		try {
			await register(this.usernameInput.value.trim(), this.passwordInput.value);
			this.say("Account created — you're signed in.");
			await this.afterSignIn();
		} catch (e) {
			this.say(e instanceof AccountError ? e.message : "Could not create the account.");
		} finally {
			this.busy = false;
		}
	}

	private async doMagic(): Promise<void> {
		if (this.busy) return;
		this.busy = true;
		try {
			await requestMagicLink(this.emailInput.value.trim());
			this.say("Sign-in link sent — check your email. It expires in 15 minutes and works once.");
		} catch (e) {
			this.say(
				e instanceof AccountError
					? e.status === 503
						? "Email sign-in isn't configured on the server yet (it needs a mail key) — username/password and Google work independently."
						: e.message
					: "Could not send the link.",
			);
		} finally {
			this.busy = false;
		}
	}

	private async doHouse(): Promise<void> {
		if (this.busy) return;
		this.busy = true;
		try {
			const houses = await myHouses();
			if (houses.length > 0) {
				const { house } = await getHouse(houses[0].id);
				this.house = house;
				this.houseText.text = `Your house: "${house.name || "My House"}" (${house.templateId}) · revision ${house.revision} · ${house.placedEntities.length} things placed · saved in the cloud`;
			} else {
				this.house = await createHouse("My House");
				this.houseText.text = `House created: ${this.house.houseId} (${this.house.templateId}) · revision 0 · saved in the cloud, tied to your account`;
			}
		} catch (e) {
			this.say(e instanceof AccountError ? e.message : "House request failed.");
		} finally {
			this.busy = false;
		}
	}

	private async doLogout(): Promise<void> {
		await logout();
		this.house = null;
		await this.refresh();
		this.say("Signed out. Your house stays saved in the cloud.");
	}

	private goBack(): void {
		if (this.sceneConfig.onBack) this.sceneConfig.onBack();
		else void SceneTransition.popWithFade(this.app);
	}

	protected onUpdate(_dt: number): void {
		if (InputManager.isKeyPressed(Key.Escape)) this.goBack();
	}
}
