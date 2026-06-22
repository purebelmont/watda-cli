// Dry-run for foreign_dating preset: calls Haiku, prints prompts, no image gen.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONFIG = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));

const scriptPath = process.argv[2];
const channel = process.argv[3] || 'englishwatda';
if (!scriptPath) {
  console.error('Usage: node dry_run_foreign.mjs <script.txt> [channel]');
  process.exit(1);
}
const script = fs.readFileSync(scriptPath, 'utf8').trim();
const ch = CONFIG.channels[channel];
const numImages = 10;

const direction = `Visual style: Korean × foreigner romantic/social contact content for English-learning Korean audience (20-30s). NARRATIVE VIGNETTE mode — varied locations, characters, camera angles to make a 10-shot reel feel cinematic, not repetitive.
CHARACTERS (mix freely across shots):
- Korean person 20s late: choose gender each shot based on narration (default female unless script implies male). Beautiful natural features, modern casual style.
- Foreigner 20s-30s: vary ethnicity across shots — white European, Black American, Latino, mixed Asian. Stylish casual outfit. Approachable confident vibe.
- Sometimes BOTH in same shot (cafe date, walking together, bar table) when narration implies meeting.
SETTINGS (choose 4-6 different per video, NEVER stick to one location):
- Cozy Seoul cafe at golden hour with warm pendant lamps
- Itaewon or Hongdae street at neon night with rain reflections
- Modern bedroom at night with soft bedside lamp
- Outdoor rooftop bar with city skyline bokeh at dusk
- Subway or bus interior with cool window daylight on face
- Cafe terrace patio with warm afternoon backlight
- Convenience store at night with cool fluorescent lighting (modern Seoul vibe)
- Studio apartment kitchen island with morning sunlight
SHOT MIX across the ${numImages} prompts:
- ~30% Korean person solo with phone (texting, reading, waiting)
- ~30% Foreigner solo with phone (different ethnicity each appearance)
- ~10-20% Both together (cafe date, walking, bar conversation) — only when narration leads there
- ~20% Object/abstract shots breaking the rhythm: phone screen close-up with chat bubble shapes, coffee cup with phone face-down, neon reflection on wet pavement, empty chair across cafe table, hand holding phone with notification glow, latte art top-down
CAMERA ANGLES — vary every shot, NEVER two consecutive same angle:
wide environmental shot / medium portrait / close-up of face / extreme close-up of hands on phone / POV first-person hands typing / over-shoulder reading screen / top-down on table / side profile / object detail
NARRATIVE PHASES for DM/texting scripts (use as guide):
- Phase 1 (shots 1-3): SETUP — alone, notification arrives, opens phone
- Phase 2 (shots 4-6): RESPONSE — typing, hesitating, sending
- Phase 3 (shots 7-10): CONNECTION — other side receives, hint of meeting or smile of resolution
TIME-OF-DAY variation — sprinkle across the sequence: golden hour cafe / blue hour street / neon night / morning warm light / late night bedroom lamp.
AESTHETIC: shot on 35mm film, kodak portra 400, shallow depth of field f/1.8, varied warm/cool color grade per scene to maintain visual interest, natural skin texture, candid magazine editorial.
NEVER include: any readable text, Hangul, English words, menu boards, signs (use abstract neon shapes if street scenes need glow), books with visible text, screens with readable messages, cyberpunk, AI/tech imagery.`;

const storyboard = `NARRATIVE VIGNETTE MODE — make ${numImages} shots feel like a cinematic reel with VARIETY:

This is NOT a two-character locked storyboard. Instead, each shot is its own mini-scene. Aim for visual EXCITEMENT and VARIETY across the sequence — different settings, different characters, different camera angles, different time of day.

Step 1: Decide a brief NARRATIVE SPINE (what story does the ${numImages}-shot sequence tell?):
- For DM/texting scripts: notification arrives → Korean person reacts → considers reply → types → sends → foreigner sees it → meeting hinted at the end
- For pickup/first-meet scripts: bar/cafe encounter → exchange → number swap → texting later
- For date scripts: prep → meeting → conversation → late-night text

Step 2: Pick 4-6 DIFFERENT settings across the ${numImages} shots (NEVER use the same location more than 2 times). Pick from: cozy cafe golden hour, Itaewon/Hongdae neon street night, modern bedroom soft lamp night, rooftop bar dusk skyline, subway bus cool window daylight, cafe terrace warm afternoon, late-night convenience store fluorescent, studio kitchen morning light.

Step 3: Mix characters across ${numImages} shots:
- ~30% Korean person (vary expression and action — texting, reading, waiting, smiling)
- ~30% Foreigner (vary ethnicity each appearance: white European, Black American, Latino, mixed; vary gender)
- ~10-20% Both together (cafe date, walking) when narration leads there
- ~20% Object/abstract: phone screen with chat bubble shapes, coffee cup beside face-down phone, neon reflection on wet street, empty cafe chair, hand holding phone with red notification glow

Step 4: VARY camera angles — NEVER use the same angle for two consecutive shots:
wide environmental / medium portrait / close-up face / extreme close-up hands on phone / POV first-person hands / over-shoulder reading screen / top-down table / side profile / object detail

Output format — return EXACTLY ${numImages} prompts, one per line. NO headers, NO meta section, NO --- separator, NO numbering, NO blank lines between prompts, NO preamble lines that summarize characters or locations (like "Hero: ..." or "Locations: ..."). Each line is a complete self-contained prompt with character + location + action + camera + lighting baked in. The FIRST line of your output must already be the first complete prompt for shot 1 — do NOT precede it with any summary or list.`;

const sys = `You generate vivid English visual prompts for image generation, paired with a Korean narration script.
Channel context: ${ch?.description || ''}

${direction}

${storyboard}

CRITICAL OUTPUT RULES — violations break the pipeline:
- Output EXACTLY ${numImages} prompt lines. Each line is ONE complete prompt.
- NO shot labels, NO shot numbers, NO headers like "Shot 1 — HOOK" or "(Female, ...)", NO markdown asterisks (**...**), NO commentary, NO blank lines between prompts.
- Each line starts directly with the literal character description (e.g. "Korean woman late 20s, ..." or "White European man late 20s, ...").
- Each prompt is 1-2 sentences max.
- CRITICAL: Image generators (Flux) CANNOT produce readable Korean/Hangul text. NEVER describe signs, menu boards, screens with messages, books with visible text. Express conversational beats via empty chat-bubble shapes or facial expressions.
- Every prompt must end with: ", no text, no letters, no signs, no writing, no logo, blurred unreadable screen if phone visible".`;

const AnthropicPkg = await import('@anthropic-ai/sdk');
const Anthropic = AnthropicPkg?.default || AnthropicPkg;
const client = new Anthropic({ apiKey: CONFIG.anthropic_api_key });

console.log('=== HAIKU PROMPT OUTPUT ===\n');

const resp = await client.messages.create({
  model: 'claude-haiku-4-5-20251001',
  max_tokens: 3000,
  system: sys,
  messages: [{ role: 'user', content: `Korean narration:\n\n${script}\n\nReturn ${numImages} prompts that flow with the narration. Setting: this script is about a club encounter, so anchor visuals in club/bar/nightlife scenes plus other supporting venues.` }],
});
console.log(resp.content[0].text);
