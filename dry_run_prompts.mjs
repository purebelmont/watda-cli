// Dry-run: call Haiku with the same system prompt cmdFlux uses, print the result
// without generating any images.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONFIG = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));

const scriptPath = process.argv[2];
const channel = process.argv[3] || 'ulsanwatda';
if (!scriptPath) {
  console.error('Usage: node dry_run_prompts.mjs <script.txt> [channel]');
  process.exit(1);
}
const script = fs.readFileSync(scriptPath, 'utf8').trim();
const ch = CONFIG.channels[channel];

// Mirror the VISUAL_DIRECTION + system prompt from flux.js (dating preset)
const VISUAL_DIRECTION_DATING = `Visual style: Korean dating/relationship content for 30-40yo male audience (70% men, 30% women). Two locked heroes in a texting conversation — viewer sees BOTH sides of the chat.
TWO HEROES:
- HERO_F (female, used in 5 of 8 shots): Beautiful Korean woman late 20s, natural elegant features, soft skin, long black hair or chic shoulder-length bob, no heavy makeup, natural beauty editorial style. Expressions: softly smiling at text, biting lip, eyes lighting up, contemplative gaze. Front-face or 3/4 angle preferred.
- HERO_M (male, used in 3 of 8 shots): Korean man late 20s-30s, clean handsome features, well-groomed but not overly polished, casual stylish outfit (knit sweater, button-up). Often shown from back-of-head, hands-only, or 3/4 profile — viewer self-identifies. Expressions: thumb hovering before sending, slight smile reading reply, focused typing, looking at phone with hope.
SHOT ORDER intuition (8 shots ≈ 5F + 3M, interleave to match narration beats):
- Open with HERO_F (hook the male viewer's eye), then alternate to HERO_M (viewer projects himself), back to HERO_F for emotional payoff
- Conversation pattern: her texting → his hands typing reply → her smile → his back of head reading → her bedroom waiting → his phone-glow face → her cafe → his quiet POV
ACTION (always involves the phone):
- Holding smartphone, typing with both thumbs
- Reading phone screen, light reflected on face
- Phone resting on table, hand near it, watching for notification
- Lying on bed scrolling, soft hair on pillow (F only)
- At cafe with phone, coffee in other hand
- Back of head at desk/window looking at phone (M preferred)
SETTINGS (mix freely — color grade unifies the look):
- F: cozy cafe with warm pendant lighting, bedroom at night with soft lamp, living room couch with throw blanket, outdoor cafe terrace at golden hour, subway with window light
- M: home office desk with warm lamp, bachelor apartment kitchen, car driver seat at night, gym locker bench, sofa with one foot up, balcony at dusk with city lights
PHONE rendering: phone visible but screen is intentionally blurred glow or shows empty chat-bubble SHAPES only (no readable text). Notification badge as abstract red dot.
AESTHETIC: shot on 35mm film, kodak portra 400, shallow depth of field f/1.8, natural skin texture, soft bokeh, korean beauty editorial photography, magazine quality, candid not posed, golden-hour or warm tungsten lighting, cinematic warm-cool color grade.
NEVER include: signage, shop signs, neon signs, menu boards, chalkboards, posters, books with visible text, screens with readable messages, any Hangul/Korean characters, any letters of any language, cyberpunk, neon sci-fi, AI/tech imagery, holograms.`;

const numImages = 8;
const sys = `You generate vivid English visual prompts for image generation, paired with a Korean narration script.
Channel context: ${ch?.description || ''}

${VISUAL_DIRECTION_DATING}

STORYBOARD MODE — make the ${numImages} images feel like ONE cohesive shoot, not random images:

Step 1: Lock TWO heroes (use them VERBATIM in every prompt where they appear):
- HERO_F: one-line locked female character (Korean woman late 20s, hair, outfit, distinguishing feature)
- HERO_M: one-line locked male character (Korean man late 20s-30s, hair, outfit, distinguishing feature)

Step 2: Lock TWO locations (one for each hero):
- LOCATION_F: where the woman is shot
- LOCATION_M: where the man is shot
The two locations together tell the story of a texting conversation between them.

Step 3: Distribute ${numImages} shots with STRICT ratio — EXACTLY ${Math.ceil(numImages * 5 / 8)} female shots and EXACTLY ${Math.floor(numImages * 3 / 8)} male shots. Count them carefully before writing. The female:male ratio MUST be 5:3 for an 8-shot sequence. Do NOT alternate perfectly — give two female shots in a row at the emotional payoff moments (shots 1, 5, 7 are typically female; shots 2, 4, 6 are male; shots 3, 8 are female). Open AND close with HERO_F so the male viewer sees attractive women first and last. Each prompt must:
- Start with the relevant locked hero description (copy verbatim)
- Stay in that hero's locked location
- Vary camera angle / framing / action+expression to match the narration beat

Output format — return EXACTLY this structure, nothing else:

HERO_F: <one-line locked female character>
HERO_M: <one-line locked male character>
LOCATION_F: <one-line locked female location>
LOCATION_M: <one-line locked male location>
---
<prompt 1>
<prompt 2>
...
<prompt ${numImages}>

Hard rules:
- Each prompt is 1-2 sentences max, must contain the relevant HERO_F or HERO_M description verbatim and reference its LOCATION
- Vary shot type across the sequence: wide → medium → close-up of face → close-up of hands → reaction shot → over-shoulder
- CRITICAL: Image generators (Flux) CANNOT produce readable Korean/Hangul text — they make gibberish glyphs. NEVER describe signs, menu boards, chalkboards, posters, screens with messages, books with visible text. Express conversational beats via empty chat-bubble shapes or facial expressions, never readable content.
- Every prompt must end with: ", no text, no letters, no signs, no writing, no logo, blurred unreadable screen if phone visible".`;

const AnthropicPkg = await import('@anthropic-ai/sdk');
const Anthropic = AnthropicPkg?.default || AnthropicPkg;
const client = new Anthropic({ apiKey: CONFIG.anthropic_api_key });

console.log('=== SCRIPT ===');
console.log(script);
console.log('\n=== HAIKU OUTPUT ===\n');

const resp = await client.messages.create({
  model: 'claude-haiku-4-5-20251001',
  max_tokens: 3000,
  system: sys,
  messages: [{ role: 'user', content: `Korean narration:\n\n${script}\n\nReturn HERO, LOCATION, then ${numImages} prompts that flow in order with the narration.` }],
});
console.log(resp.content[0].text);
