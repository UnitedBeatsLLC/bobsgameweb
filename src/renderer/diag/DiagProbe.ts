/**
 * DiagProbe — the /diag/ pixel probe for board item M1 (the white
 * rectangle on /play/ that reproduces only in the cloud browser).
 *
 * Approved by Robert Dec 30, 2026 (board item 33(b)): "a diagnostic
 * that logs real geometry beats another week of the oldest
 * verification debt in the lane."
 *
 * The probe answers one question with logged geometry: is the white
 * at the top-right of the viewport INSIDE the game's canvas bitmap,
 * or is it a DOM element painted above the canvas? The cloud browser
 * cannot evaluate JavaScript, so the report renders into a large-text
 * DOM overlay — its screenshot is the evidence channel.
 *
 * Diag mode only: index.ts enables this when the path starts with
 * /diag or the query carries ?diag, and only then is the WebGL
 * context created with preserveDrawingBuffer so readPixels can see
 * the last presented frame outside the render loop. Production
 * builds never start the probe and never pay for the preserved
 * buffer.
 */

export function isDiagMode(pathname: string, search: string): boolean {
	if (pathname.startsWith("/diag")) return true;
	try {
		return new URLSearchParams(search).has("diag");
	} catch {
		return false;
	}
}

/** Classify one RGBA pixel for the report. */
export function classifyPixel(
	r: number,
	g: number,
	b: number,
	a: number,
): string {
	if (r >= 250 && g >= 250 && b >= 250) return "WHITE";
	if (r <= 5 && g <= 5 && b <= 5) return "BLACK";
	return `rgb(${r},${g},${b},a=${a})`;
}

/** Short human description of the element on top at a point. */
export function describeElement(el: Element | null, canvas: Element): string {
	if (!el) return "none";
	const id = el.id ? `#${el.id}` : "";
	const cls =
		typeof el.className === "string" && el.className
			? `.${el.className.split(/\s+/).slice(0, 2).join(".")}`
			: "";
	if (el === canvas) return "MAIN-CANVAS";
	// A *different* canvas must not read as the main one — v1 printed a
	// bare "CANVAS" for both, which left the M1 verdict ambiguous.
	if (el.tagName === "CANVAS") return `OTHER-CANVAS${id}${cls}`;
	return `${el.tagName}${id}${cls}`;
}

/** One-line census entry for a canvas/iframe: tag, id, rect. */
export function censusLine(
	el: Element,
	index: number,
	isMain: boolean,
): string {
	const r = el.getBoundingClientRect();
	const id = el.id ? `#${el.id}` : "";
	return (
		`${el.tagName}[${index}]${id}${isMain ? "=MAIN" : ""} ` +
		`at ${Math.round(r.left)},${Math.round(r.top)} size ${Math.round(r.width)}x${Math.round(r.height)}`
	);
}

/**
 * Sample points across the top-right of the canvas, in client
 * coordinates: the M1 rectangle was ~235x140 px at the top-right, so
 * the grid covers that footprint at several depths.
 */
export function samplePoints(rect: {
	left: number;
	top: number;
	width: number;
	height: number;
}): Array<{ x: number; y: number }> {
	const right = rect.left + rect.width;
	const pts: Array<{ x: number; y: number }> = [];
	for (const dx of [36, 110, 200]) {
		for (const dy of [28, 76, 124]) {
			pts.push({ x: Math.round(right - dx), y: Math.round(rect.top + dy) });
		}
	}
	return pts;
}

interface ProbeApp {
	canvas: HTMLCanvasElement;
	renderer: { resolution?: number };
}

export function startDiagProbe(app: ProbeApp): void {
	const overlay = document.createElement("div");
	overlay.id = "diag-probe-overlay";
	overlay.style.cssText = [
		"position:fixed",
		"left:8px",
		"top:8px",
		"z-index:2147483647",
		"pointer-events:none",
		"background:rgba(0,0,0,0.88)",
		"color:#7dff9a",
		"font:13px/1.5 monospace",
		"padding:10px 12px",
		"max-width:92vw",
		"white-space:pre",
		"border:2px solid #7dff9a",
	].join(";");
	overlay.textContent = "DIAG PROBE starting…";
	document.body.appendChild(overlay);

	const gl = (app.canvas.getContext("webgl2") ||
		app.canvas.getContext("webgl")) as WebGLRenderingContext | null;

	let tick = 0;
	const run = () => {
		tick++;
		try {
			const rect = app.canvas.getBoundingClientRect();
			const lines: string[] = [];
			lines.push(`DIAG PROBE tick ${tick} — M1 white-rectangle hunt`);
			lines.push(
				`window ${window.innerWidth}x${window.innerHeight} dpr=${window.devicePixelRatio || 1} ` +
					`canvasCSS ${Math.round(rect.width)}x${Math.round(rect.height)} ` +
					`buffer ${app.canvas.width}x${app.canvas.height}`,
			);
			const bg = (window as unknown as { __bg?: any }).__bg;
			const scene = bg?.StateManager?.current;
			lines.push(
				`scene=${scene?.constructor?.name ?? "?"} map=${scene?.currentMapName ?? "?"}`,
			);
			const canvases = Array.from(document.querySelectorAll("canvas"));
			lines.push(`canvases in document: ${canvases.length}`);
			canvases.forEach((c, i) =>
				lines.push("  " + censusLine(c, i, c === app.canvas)),
			);
			const iframes = Array.from(document.querySelectorAll("iframe"));
			lines.push(`iframes in document: ${iframes.length}`);
			iframes.forEach((f, i) => lines.push("  " + censusLine(f, i, false)));
			let domOnTop = 0;
			let whiteInCanvas = 0;
			let sampled = 0;
			for (const p of samplePoints(rect)) {
				const el = document.elementFromPoint(p.x, p.y);
				const desc = describeElement(el, app.canvas);
				let pix = "n/a";
				if (gl) {
					const sx = (p.x - rect.left) * (app.canvas.width / rect.width);
					const sy =
						app.canvas.height -
						(p.y - rect.top) * (app.canvas.height / rect.height) -
						1;
					const buf = new Uint8Array(4);
					gl.readPixels(
						Math.floor(sx),
						Math.floor(sy),
						1,
						1,
						gl.RGBA,
						gl.UNSIGNED_BYTE,
						buf,
					);
					pix = classifyPixel(buf[0], buf[1], buf[2], buf[3]);
				}
				sampled++;
				if (desc !== "MAIN-CANVAS") domOnTop++;
				if (desc === "MAIN-CANVAS" && pix === "WHITE") whiteInCanvas++;
				lines.push(`(${p.x},${p.y}) top=${desc} pixel=${pix}`);
			}
			if (domOnTop > 0) {
				lines.push(
					`VERDICT: ${domOnTop}/${sampled} points are covered by something that is NOT the main canvas (see top= per point and the census above) — the white comes from that layer.`,
				);
			} else if (whiteInCanvas > 0) {
				lines.push(
					`VERDICT: the main canvas is on top everywhere sampled, and ${whiteInCanvas}/${sampled} of its pixels are WHITE — the white is INSIDE the game bitmap (the game draws it).`,
				);
			} else {
				lines.push(
					"VERDICT: the main canvas is on top at every sampled point and none of its pixels there are white. If a white rectangle is visible in the screenshot anyway, it is painted OUTSIDE the page (browser/compositor layer).",
				);
			}
			overlay.textContent = lines.join("\n");
		} catch (e) {
			overlay.textContent = `DIAG PROBE error: ${String(e)}`;
		}
	};
	run();
	window.setInterval(run, 1500);
}
