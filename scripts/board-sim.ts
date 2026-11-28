/**
 * A pretend Autodarts board manager for trying the app without a board.
 * Serves `GET /api/state` like the real one, plus a page at / where a click
 * on the board throws a dart there and a button pulls the darts out.
 *
 *   npm run board-sim            # listens on :3180
 *   then set the board address in Settings to http://localhost:3180
 */
import { createServer } from "node:http";
import { NUMBER_ORDER, RING_MM, segmentAt, type BoardSnapshot } from "../core/board";

const PORT = Number(process.env.SIM_PORT ?? 3180);
const TAKEOUT_MS = 1500;

let state: BoardSnapshot = { connected: true, running: true, status: "Throw", event: "Ready", numThrows: 0, throws: [] };

function throwAt(x: number, y: number) {
  if (state.status !== "Throw" || state.numThrows >= 3) return;
  const { at: _at, aim: _aim, ...segment } = segmentAt({ x, y });
  state = { ...state, event: "Throw detected", numThrows: state.numThrows + 1, throws: [...state.throws, { segment, coords: { x, y } }] };
}

function takeout() {
  if (state.numThrows === 0) return;
  state = { ...state, status: "Takeout", event: "Takeout started" };
  setTimeout(() => {
    state = { ...state, status: "Throw", event: "Takeout finished", numThrows: 0, throws: [] };
  }, TAKEOUT_MS);
}

/** A regulation board as SVG, in board coordinates (y flipped for SVG), with the numbers round the outside. */
function boardSvg(): string {
  const r = (mm: number) => mm / RING_MM.doubleOut;
  const at = (deg: number, radius: number) => {
    const rad = (deg * Math.PI) / 180;
    return `${(radius * Math.sin(rad)).toFixed(4)} ${(-radius * Math.cos(rad)).toFixed(4)}`;
  };
  const wedge = (r1: number, r2: number, from: number, to: number, fill: string) =>
    `<path fill="${fill}" d="M${at(from, r2)}A${r2} ${r2} 0 0 1 ${at(to, r2)}L${at(to, r1)}A${r1} ${r1} 0 0 0 ${at(from, r1)}Z"/>`;
  const parts = [`<circle r="1.25" fill="#000"/>`];
  NUMBER_ORDER.forEach((n, i) => {
    const from = i * 18 - 9;
    const to = from + 18;
    const dark = i % 2 === 0;
    const single = dark ? "#1d1f22" : "#e8e2cf";
    const ring = dark ? "#c8312f" : "#1f8a4c";
    parts.push(
      wedge(r(RING_MM.outerBull), r(RING_MM.trebleIn), from, to, single),
      wedge(r(RING_MM.trebleIn), r(RING_MM.trebleOut), from, to, ring),
      wedge(r(RING_MM.trebleOut), r(RING_MM.doubleIn), from, to, single),
      wedge(r(RING_MM.doubleIn), r(RING_MM.doubleOut), from, to, ring),
    );
    const [x, y] = at(i * 18, 1.12).split(" ");
    parts.push(`<text x="${x}" y="${y}" fill="#fff" font-size=".13" font-weight="700" text-anchor="middle" dominant-baseline="central" font-family="system-ui">${n}</text>`);
  });
  parts.push(`<circle r="${r(RING_MM.outerBull)}" fill="#1f8a4c"/>`, `<circle r="${r(RING_MM.bull)}" fill="#c8312f"/>`);
  return parts.join("");
}

const PAGE = `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<title>Board simulator</title>
<style>body{background:#16181a;color:#eee;font-family:system-ui;display:grid;place-items:center;gap:12px;margin:0;padding:16px}
svg{width:min(90vw,70vh);cursor:crosshair}button{font:inherit;padding:12px 20px;background:#8ab80a;border:0;font-weight:700}</style>
<h2>Board simulator</h2><div id=s></div>
<svg viewBox="-1.28 -1.28 2.56 2.56" id=b>${boardSvg()}<g id=d></g></svg>
<button onclick="fetch('/sim/takeout',{method:'POST'})">Pull darts out</button>
<script>
const b=document.getElementById('b');
b.onclick=e=>{const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(b.getScreenCTM().inverse());
fetch('/sim/throw',{method:'POST',body:JSON.stringify({x:p.x,y:-p.y})})};
const poll=async()=>{const s=await (await fetch('/api/state')).json();
document.getElementById('s').textContent=s.status+' · '+s.throws.map(t=>t.segment.name).join(' ');
document.getElementById('d').innerHTML=s.throws.map(t=>'<circle cx='+t.coords.x+' cy='+(-t.coords.y)+' r=.03 fill=#ffe15a stroke=#000 stroke-width=.008 />').join('')};poll();setInterval(poll,300);
</script>`;

createServer((req, res) => {
  const send = (code: number, body: unknown, type = "application/json") => {
    res.writeHead(code, { "Content-Type": type });
    res.end(typeof body === "string" ? body : JSON.stringify(body));
  };
  let body = "";
  req.on("data", (chunk) => (body += chunk));
  req.on("end", () => {
    const route = `${req.method} ${req.url?.split("?")[0]}`;
    switch (route) {
      case "GET /":
        return send(200, PAGE, "text/html; charset=utf-8");
      case "GET /api/state":
        return send(200, state);
      case "POST /sim/throw": {
        const { x, y } = JSON.parse(body) as { x: number; y: number };
        throwAt(x, y);
        return send(200, { ok: true });
      }
      case "POST /sim/takeout":
        takeout();
        return send(200, { ok: true });
      case "PUT /api/start":
        state = { ...state, running: true, status: "Throw", event: "Started" };
        return send(200, { ok: true });
      case "PUT /api/stop":
        state = { ...state, running: false, status: "Stopped", event: "Stopped" };
        return send(200, { ok: true });
      case "POST /api/reset":
        state = { ...state, numThrows: 0, throws: [], status: state.running ? "Throw" : state.status };
        return send(200, { ok: true });
      case "POST /api/config/calibration/auto":
        return send(200, { ok: true });
      default:
        return send(404, { error: "Not found" });
    }
  });
}).listen(PORT, () => console.info(`Board simulator on http://localhost:${PORT}`));
