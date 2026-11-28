/**
 * Generates the caller's clips with ElevenLabs text-to-speech into
 * web/public/sounds/commentary/, skipping clips that already exist, and
 * writes manifest.json (how many takes each clip has).
 *
 *   npm run commentary -- --dry   # list what would be generated
 *   npm run commentary
 *
 * Needs ELEVENLABS_API_KEY in .env and ffmpeg on the PATH. Read the
 * licence note in the commentary folder before publishing new clips.
 */
import { ElevenLabsClient } from "@elevenlabs/elevenlabs-js";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// "Daniel", a steady British broadcaster's voice.
const VOICE = "onwK4e9ZLuTAKqWW03F9";
const MODEL = "eleven_v4";
const OUT = join(import.meta.dirname, "..", "web", "public", "sounds", "commentary");

const ONES = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

/** 140 → "one hundred and forty", the way a darts caller says it. */
function words(n: number): string {
  if (n >= 100) return n === 100 ? "one hundred" : `one hundred and ${words(n - 100)}`;
  if (n <= 20) return ONES[n];
  return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : "");
}

const capital = (s: string) => s[0].toUpperCase() + s.slice(1);

// Totals no three darts can make.
const IMPOSSIBLE = new Set([163, 166, 169, 172, 173, 175, 176, 178, 179]);
// Already excited in their normal take; must match ENTHUSIASTIC in web/src/sound.ts.
const ENTHUSIASTIC = new Set(["t17", "t18", "t19", "t20", "d16", "d20", "b50"]);

/** Clip name → its takes. Playback picks a take at random. */
function script(): Record<string, string[]> {
  const clips: Record<string, string[]> = {};
  const plain: Record<string, string> = { b25: "Twenty-five", b50: "Bullseye" };
  for (let n = 1; n <= 20; n++) {
    const w = ONES[n];
    // Singles are only ever the bare number, so they're one plain take.
    clips[`s${n}`] = [`${capital(w)}.`];
    clips[`d${n}`] = n === 16 || n === 20 ? [`Double ${w}!`, `[pleased] Lovely, double ${w}.`] : [`Double ${w}.`, `That's double ${w}.`];
    clips[`t${n}`] = n === 20 ? ["[excited] Treble twenty!", "[excited] Oh, treble twenty!", "[excited] Big treble twenty!"] : n >= 17 ? [`[excited] Treble ${w}!`, `[pleased] Lovely, treble ${w}!`] : [`Treble ${w}.`, `Treble ${w}, nice.`];
    plain[`d${n}`] = `Double ${w}`;
    plain[`t${n}`] = `Treble ${w}`;
  }
  clips.b25 = ["Twenty-five."];
  clips.b50 = ["[excited] Bullseye!"];
  for (const [key, text] of Object.entries(plain)) {
    if (ENTHUSIASTIC.has(key)) clips[`${key}-flat`] = [`${text}.`];
    else clips[`${key}-win`] = [`[excited] ${text}!`];
  }
  clips.miss = ["Miss."];
  clips.bust = ["[disappointed] Bust."];
  clips.target = ["Target:"];
  clips.win = [
    "[excited] Game shot!",
    "[excited] Game shot, and the match!",
    "[excited] That's the game! Well thrown!",
    "[excited] Winner! Brilliant darts!",
    "[excited] And that's the match! Superb!",
    "[excited] What a finish! Game over!",
  ];
  clips.visit0 = ["No score."];
  for (let n = 1; n <= 180; n++) {
    if (IMPOSSIBLE.has(n)) continue;
    clips[`visit${n}`] = [n === 180 ? "[shouting] One hundred and eighty!" : n >= 100 ? `[excited] ${capital(words(n))}!` : `${capital(words(n))}.`];
  }
  return clips;
}

const clips = script();
mkdirSync(OUT, { recursive: true });
const todo = Object.entries(clips).flatMap(([key, takes]) =>
  takes.map((text, i) => ({ file: join(OUT, `${key}-${i + 1}.mp3`), text })).filter((c) => !existsSync(c.file)),
);
console.info(`${todo.length} clips to generate (~${todo.reduce((n, c) => n + c.text.length, 0)} characters).`);

if (process.argv.includes("--dry")) {
  for (const c of todo) console.info(`  ${c.text}`);
} else {
  const client = new ElevenLabsClient();
  for (const c of todo) {
    const audio = await client.textToSpeech.convert(VOICE, {
      text: c.text,
      modelId: MODEL,
      languageCode: "en",
      outputFormat: "pcm_24000",
      voiceSettings: { stability: 0.4, similarityBoost: 0.75 },
    });
    const pcm = Buffer.from(await new Response(audio).arrayBuffer());
    // Trim silence at both ends so the call follows the dart at once, then
    // mono 64 kbps MP3: plenty for speech, and every browser plays it.
    const trim = "silenceremove=start_periods=1:start_threshold=-50dB";
    const mp3 = execFileSync(
      "ffmpeg",
      ["-hide_banner", "-loglevel", "error", "-f", "s16le", "-ar", "24000", "-ac", "1", "-i", "pipe:0", "-af", `${trim},areverse,${trim},areverse`, "-c:a", "libmp3lame", "-b:a", "64k", "-f", "mp3", "pipe:1"],
      { input: pcm, maxBuffer: 16 * 1024 * 1024 },
    );
    writeFileSync(c.file, mp3);
    console.info(`  ${c.text}`);
  }
  writeFileSync(join(OUT, "manifest.json"), `${JSON.stringify(Object.fromEntries(Object.entries(clips).map(([k, t]) => [k, t.length])), null, 2)}\n`);
}
