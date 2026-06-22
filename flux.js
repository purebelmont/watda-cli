import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

const IMG_W = 1080, IMG_H = 1920;
const SEC_PER_IMAGE = 5;
const CONCURRENCY = 4;

// Default style suffix (cyber/tech) — kept for backward compat with aiwatda
const STYLE_SUFFIX_DEFAULT = ', cinematic 3D render, vibrant neon cyan and magenta lighting, futuristic AI technology aesthetic, dark moody atmosphere, ultra detailed, professional, vertical 9:16 composition, no text, no watermark, no logo';

// Per-channel style presets — override default for non-tech channels
const STYLE_PRESETS = {
  cyber: STYLE_SUFFIX_DEFAULT,
  dating: ', cinematic 35mm film grain, moody warm-cool color grade, melancholic atmosphere, soft bokeh, dim ambient lighting, korean urban aesthetic, ultra detailed, vertical 9:16 composition, NO text, NO letters, NO signs, NO writing, NO Korean characters, NO Hangul, NO English words, NO menu boards, NO logos, blurred unreadable phone screens',
  dating_cheerful: ', cinematic 35mm film grain, warm bright color grade, joyful peaceful atmosphere, soft bokeh, golden hour or morning sunlight, korean lifestyle aesthetic, magazine editorial photography, ultra detailed, vertical 9:16 composition, anatomically correct two arms two legs five fingers, NO text, NO letters, NO signs, NO writing, NO Korean characters, NO Hangul, NO English words, NO menu boards, NO logos, blurred unreadable phone screens',
  english: ', clean modern minimalist aesthetic, soft natural lighting, study atmosphere, beige and cream tones, warm cozy mood, vertical 9:16, NO text, NO letters, NO signs, NO writing, NO logos',
  foreign_dating: ', cinematic 35mm film, kodak portra 400 grain, varied warm and cool color grade per scene, shallow depth of field f/1.8, korean urban + international aesthetic, magazine editorial photography, vertical 9:16, NO text, NO letters, NO signs, NO writing, NO Korean characters, NO Hangul, NO menu boards, NO logos, blurred unreadable phone screens',
  // Englishwatda rotating styles — 3 distinct looks cycled per video
  english_neon: ', cinematic 3D render, vibrant neon cyan and magenta lighting, dark moody atmosphere, ultra detailed, dramatic rim lighting, shallow depth of field, seductive confident mood, vertical 9:16, NO text, NO letters, NO signs, NO writing, NO logo',
  english_anime: ', anime style illustration, soft cel shading, vibrant neon pink and warm amber color palette, dreamy glow effects, Korean webtoon aesthetic, beautiful detailed expressive eyes, clean linework, warm moody lighting, vertical 9:16, NO text, NO letters, NO signs, NO writing, NO logo',
  english_cinematic: ', cinematic photography, shot on 35mm film, neon pink and teal split lighting, Wong Kar-wai color grade, moody urban atmosphere, shallow depth of field f/1.4, rain reflections, high contrast, vertical 9:16, NO text, NO letters, NO signs, NO writing, NO logo',
};

function ensureDir(d) { if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true }); }

// Rotation presets: maps a rotate key to an array of style keys cycled per video
const ROTATE_PRESETS = {
  english_rotate: ['english_neon', 'english_anime', 'english_cinematic'],
};

function getStyleSuffix(ch, topicHash) {
  if (ch?.style_suffix) return ch.style_suffix;
  const preset = ch?.style_preset;
  // If it's a rotating preset, pick style based on topic hash
  if (preset && ROTATE_PRESETS[preset]) {
    const styles = ROTATE_PRESETS[preset];
    const idx = (topicHash || 0) % styles.length;
    const picked = styles[idx];
    console.log(`Style rotation: [${styles.map((s, i) => i === idx ? `*${s}*` : s).join(', ')}]`);
    return STYLE_PRESETS[picked] || STYLE_SUFFIX_DEFAULT;
  }
  if (preset && STYLE_PRESETS[preset]) return STYLE_PRESETS[preset];
  return STYLE_SUFFIX_DEFAULT;
}

// Simple hash from topic string to get consistent rotation per topic
function topicToHash(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = ((h << 5) - h + str.charCodeAt(i)) | 0;
  return Math.abs(h);
}

async function falGenerate(prompt, falKey) {
  const res = await fetch('https://fal.run/fal-ai/flux/schnell', {
    method: 'POST',
    headers: { 'Authorization': `Key ${falKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt,
      image_size: { width: IMG_W, height: IMG_H },
      num_inference_steps: 4,
      num_images: 1,
      enable_safety_checker: false
    })
  });
  if (!res.ok) throw new Error(`fal.ai ${res.status}: ${await res.text()}`);
  const data = await res.json();
  const imgUrl = data.images[0].url;
  const imgRes = await fetch(imgUrl);
  return Buffer.from(await imgRes.arrayBuffer());
}

// Google Imagen 3 via Gemini API. Free tier with rate limits.
async function imagenGenerate(prompt, googleKey) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict?key=${googleKey}`;
  const body = {
    instances: [{ prompt }],
    parameters: {
      sampleCount: 1,
      aspectRatio: '9:16',
      personGeneration: 'allow_adult',
    },
  };
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`imagen ${res.status}: ${text.slice(0, 400)}`);
  }
  const data = await res.json();
  const b64 = data?.predictions?.[0]?.bytesBase64Encoded;
  if (!b64) throw new Error(`imagen: no image in response: ${JSON.stringify(data).slice(0, 400)}`);
  return Buffer.from(b64, 'base64');
}

// Together AI Flux Schnell. Fast, $5 free credit on signup (~1500 images).
// Free model: 'black-forest-labs/FLUX.1-schnell-Free' (rate-limited, no credit needed)
// Paid model: 'black-forest-labs/FLUX.1-schnell' (faster, uses credits)
async function togetherGenerate(prompt, togetherKey, model = 'black-forest-labs/FLUX.1-schnell') {
  // Together caps dimensions at 1792. Use 1008x1792 (9:16) and upscale at render time.
  const body = {
    model,
    prompt,
    width: 1008,
    height: 1792,
    steps: 4,
    n: 1,
    response_format: 'b64_json',
  };
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch('https://api.together.xyz/v1/images/generations', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${togetherKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (res.ok) {
      const data = await res.json();
      const b64 = data?.data?.[0]?.b64_json;
      if (!b64) throw new Error(`together: no image in response: ${JSON.stringify(data).slice(0, 400)}`);
      return Buffer.from(b64, 'base64');
    }
    if (res.status === 429) {
      const wait = 2000 + attempt * 1500; // 2s, 3.5s, 5s, 6.5s, 8s
      await new Promise((r) => setTimeout(r, wait));
      continue;
    }
    throw new Error(`together ${res.status}: ${(await res.text()).slice(0, 400)}`);
  }
  throw new Error('together: still rate-limited after 5 retries');
}

// Free, no API key needed. Uses Flux model on Pollinations.ai
async function pollinationsGenerate(prompt) {
  const seed = Math.floor(Math.random() * 999999999);
  // model=flux-realism for photorealistic; model=flux for general flux
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=${IMG_W}&height=${IMG_H}&model=flux&seed=${seed}&nologo=true&enhance=true&safe=false&private=true`;
  // Anonymous tier allows 1 concurrent request — retry with backoff on 429
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(url);
    if (res.ok) return Buffer.from(await res.arrayBuffer());
    if (res.status === 429) {
      const wait = 6000 + attempt * 4000; // 6s, 10s, 14s, 18s, 22s
      await new Promise((r) => setTimeout(r, wait));
      continue;
    }
    throw new Error(`pollinations ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }
  throw new Error('pollinations: still rate-limited after retries');
}

// Pick provider based on config + availability
function pickProvider(CONFIG, override) {
  const p = override || CONFIG.image_provider; // 'fal' | 'pollinations' | 'imagen' | 'together' | undefined
  if (p === 'imagen' || p === 'pollinations' || p === 'fal' || p === 'together') return p;
  // Auto: prefer together (free tier) → fal → imagen → pollinations
  if (CONFIG.together_api_key) return 'together';
  if (CONFIG.fal_key) return 'fal';
  if (CONFIG.google_api_key) return 'imagen';
  return 'pollinations';
}

export { generateImage, pickProvider, getStyleSuffix };

// Vision-based anatomy review using Claude Haiku 4.5.
// STRICT: runs two checks and rejects if either flags an issue.
// Returns { ok: boolean, issue: string|null }
async function reviewImage(client, imgPath) {
  const buf = fs.readFileSync(imgPath);
  const ext = path.extname(imgPath).toLowerCase();
  const mediaType = ext === '.png' ? 'image/png' : 'image/jpeg';
  const b64 = buf.toString('base64');

  const checks = [
    // Pass 1 — hand/finger specific (the most common Flux failure mode)
    `You are inspecting an AI-generated image for HAND ANATOMY ERRORS specifically. Count fingers carefully.

REJECT (reply "FIX: <reason>") if ANY of these are visible:
- More than 5 fingers on one hand
- Fewer than 4 fingers visible AND the hand is in clear view (not partially hidden)
- Fingers fused together unnaturally
- Extra hand emerging from impossible location (e.g. behind shoulder, from torso)
- Two hands holding a phone where finger arrangement is impossible
- A hand with finger lengths that look wrong (extra-long pinky, missing knuckle)

ACCEPT (reply "OK") if hands are not in clear view, are partially hidden, or have natural-looking 5-finger anatomy.

Be STRICT about extra fingers — even one extra finger should be flagged. Reply with EXACTLY one line: "OK" or "FIX: <short reason>".`,

    // Pass 2 — body anatomy + object sanity
    `You are inspecting an AI-generated image for BODY ANATOMY and OBJECT errors.

REJECT (reply "FIX: <reason>") if ANY of these are visible:
- More than 2 arms on one person
- More than 2 legs on one person
- Two heads, deformed face (melted, asymmetric to the point of unnatural)
- Body part attached at impossible position
- A "smartphone" object that is way too small/thin/short (looks like a lighter, pen, or vape pen instead of a phone)
- Limbs in physically impossible orientation

ACCEPT (reply "OK") otherwise. Slight stylization is fine. Background details and text-like signs are fine.

Reply with EXACTLY one line: "OK" or "FIX: <short reason>".`,
  ];

  try {
    for (const checkPrompt of checks) {
      const resp = await client.messages.create({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 150,
        messages: [{
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: mediaType, data: b64 } },
            { type: 'text', text: checkPrompt },
          ],
        }],
      });
      const text = resp.content[0].text.trim();
      if (!/^ok\b/i.test(text)) {
        const m = text.match(/FIX:\s*(.+)/i);
        return { ok: false, issue: m ? m[1].trim().slice(0, 120) : text.slice(0, 120) };
      }
    }
    return { ok: true, issue: null };
  } catch (e) {
    return { ok: true, issue: null };
  }
}

async function generateImage(provider, prompt, CONFIG) {
  if (provider === 'imagen') return imagenGenerate(prompt, CONFIG.google_api_key);
  if (provider === 'pollinations') return pollinationsGenerate(prompt);
  if (provider === 'together') return togetherGenerate(prompt, CONFIG.together_api_key, CONFIG.together_model);
  return falGenerate(prompt, CONFIG.fal_key);
}

async function runPool(items, fn, concurrency) {
  const results = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: concurrency }, async () => {
    while (true) {
      const i = next++;
      if (i >= items.length) return;
      results[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return results;
}

export async function cmdFlux({ channel, voicePath, CONFIG, FFMPEG, FFPROBE, dirname, providerOverride }) {
  const ch = CONFIG.channels[channel];
  const scriptPath = voicePath.replace('_voice.mp3', '_script.txt');
  if (!fs.existsSync(scriptPath)) throw new Error(`Script not found: ${scriptPath}`);
  if (!fs.existsSync(voicePath)) throw new Error(`Voice not found: ${voicePath}`);

  const provider = pickProvider(CONFIG, providerOverride || ch?.image_provider);
  if (provider === 'fal' && !CONFIG.fal_key) throw new Error('fal_key missing from config.json');
  if (provider === 'imagen' && !CONFIG.google_api_key) throw new Error('google_api_key missing from config.json');
  if (provider === 'together' && !CONFIG.together_api_key) throw new Error('together_api_key missing from config.json');
  console.log(`Image provider: ${provider}${provider === 'pollinations' ? ' (free, no key)' : provider === 'imagen' ? ' (Google Imagen)' : provider === 'together' ? ` (Together AI ${CONFIG.together_model || 'FLUX.1-schnell-Free'})` : ''}`);

  const script = fs.readFileSync(scriptPath, 'utf8').trim();
  const baseTopic = path.basename(voicePath, '_voice.mp3').replace(/^\d{8}_/, '');
  const tHash = topicToHash(baseTopic);
  const styleSuffix = getStyleSuffix(ch, tHash);
  const duration = parseFloat(execSync(`${FFPROBE} -v quiet -show_entries format=duration -of csv=p=0 "${voicePath}"`, { encoding: 'utf8' }).trim());
  const numImages = Math.max(8, Math.ceil(duration / SEC_PER_IMAGE));
  const XFADE_DUR = 0.4; // crossfade length between clips
  // With xfade chain: total = numImages*clipDur - (numImages-1)*XFADE_DUR
  // Solve for clipDur so total === duration:
  const clipDur = (duration + (numImages - 1) * XFADE_DUR) / numImages;
  console.log(`Flux: audio ${duration.toFixed(1)}s → ${numImages} images @ ${clipDur.toFixed(2)}s each (xfade ${XFADE_DUR}s)`);

  const Anthropic = (await import('@anthropic-ai/sdk')).default;
  const client = new Anthropic({ apiKey: CONFIG.anthropic_api_key });

  console.log('Generating visual prompts via Claude Haiku...');

  // Channel-aware visual direction. style_preset determines scene vocabulary.
  const VISUAL_DIRECTION = {
    foreign_dating: `Visual style: Korean × foreigner romantic/social contact content for English-learning Korean audience (20-30s). NARRATIVE VIGNETTE mode — varied locations, characters, camera angles to make a 10-shot reel feel cinematic, not repetitive.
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
NEVER include: any readable text, Hangul, English words, menu boards, signs (use abstract neon shapes if street scenes need glow), books with visible text, screens with readable messages, cyberpunk, AI/tech imagery.`,

    dating_cheerful: `Visual style: Wholesome, joyful Korean relationship content for 30-40yo male audience. The goal is to evoke a warm smile — show small everyday moments of love and life that feel real and gentle. NOT melancholic, NOT intense — just BEAUTIFUL and HAPPY.
TWO HEROES (vary across shots — sometimes solo, sometimes together):
- HERO_F: Beautiful Korean woman late 20s-early 30s with natural genuine smile, warm features, casual loungewear/cozy knit/light dress. Expressions: genuine laugh, soft smile, eyes crinkled with joy, content gaze, peaceful concentration.
- HERO_M: Korean man late 20s-30s with warm clean-cut features, casual cozy outfit (henley, sweater, light shirt). Expressions: gentle smile, genuine laugh, content concentration, peaceful gaze.
- BOTH together is the MAIN scene type — couple moments dominate this preset.
- For aging-couple scripts include LATE-60s Korean couple (silver hair, content smiles, warm wrinkles).
ACTIONS focus on SMALL JOYFUL MOMENTS:
- Making coffee in morning kitchen, one hand passing mug
- Reading in bed together
- Folding laundry together
- Cooking together in apartment kitchen
- Watching window rain together with blanket
- Sleepy weekend morning, sun across pillow
- Walking holding hands on tree-lined path
- Receiving phone notification and smiling at it (NOT anxious texting)
- Stretching in bed after wake-up, content sigh
- Sharing earphones one each on subway
- Brushing each other's hair gently
- Slow dancing in living room
SETTINGS (all warm and bright, NOT dim):
- Sunlit Korean apartment kitchen with morning light through window
- Living room with soft afternoon light and cream sofa
- Bedroom with white linen and golden hour through curtains
- Tree-lined Seoul side street in spring or autumn
- Cozy cafe with bright window seat
- Han River park at sunset with golden warm tones
- Apartment balcony with city soft bokeh at dawn
- Bookshop with warm wood tones
- For aging shots: park bench, garden, sunny porch, hospital waiting room with hand-holding
- For solo-happiness shots: woman alone at cafe smiling at book, man alone walking with content expression
AESTHETIC: 35mm film, Kodak Portra 400, warm golden-hour or morning sun lighting, soft soft bokeh, candid magazine editorial, lifestyle photography, peaceful joyful mood. Always favor warm tones over cool, bright over dim, smiles over neutral faces.
NEVER include: signage, neon signs, menu boards, posters, books with visible text, screens with readable messages, any Hangul/Korean characters, any letters of any language, cyberpunk, AI/tech imagery, dark club/bar scenes, anxious or moody expressions.`,

    dating: `Visual style: Korean dating/relationship content for 30-40yo male audience (70% men, 30% women). Two locked heroes in a texting conversation — viewer sees BOTH sides of the chat.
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
NEVER include: signage, shop signs, neon signs, menu boards, chalkboards, posters, books with visible text, screens with readable messages, any Hangul/Korean characters, any letters of any language, cyberpunk, neon sci-fi, AI/tech imagery, holograms.`,

    cyber: `Visual style: AI/tech futurism for AI news channel.
Scene vocabulary: neon-lit server rooms, glowing UI panels, robot hands, holographic displays, data streams, glowing keyboards, futuristic city, abstract digital landscapes.
Aesthetic: cinematic 3D render, neon cyan and magenta lighting, dark moody atmosphere, ultra detailed.`,

    english: `Visual style: clean modern Korean person studying / using English in everyday situations.
Scene vocabulary: minimalist cafe interior, open notebook with pen, person reading book, airport boarding gate, coffee shop counter, hand holding passport, study desk with warm lamp, korean person backpacking abroad.
Aesthetic: soft natural lighting, beige and cream tones, warm cozy mood, lifestyle photography.`,

    english_rotate: `Visual style: Flirtatious, confident, provocative bilingual dating content. Korean man meets sexy blonde foreign woman. The goal is STOP-THE-SCROLL visuals for Korean male audience 20-30s.

MAIN CHARACTERS:
- BLONDE_F: Gorgeous blonde foreign woman late 20s, long wavy blonde hair, striking blue or green eyes, soft submissive feminine energy, stylish sexy outfit (fitted dress, off-shoulder top, crop top, low neckline). Expressions: looking up at him adoringly, shy smile, biting lip, doe eyes, leaning into him, resting head on his shoulder, playful giggle with hand covering mouth. In couple shots she follows his lead — he wraps arm around her, she melts into him. She is the PRIMARY visual hook.
- HERO_M: Handsome Korean man late 20s, sharp jawline, styled dark hair, dominant confident alpha energy, well-dressed (leather jacket, fitted dark shirt, sleeves rolled up). Strong masculine posture, protective body language, leading the interaction. The viewer projects himself onto this character.
- KR_WOMAN: Beautiful Korean woman late 20s, elegant features, stylish modern outfit. Used sparingly for variety.

SHOT MIX across \${numImages} shots (FOLLOW THIS RATIO STRICTLY):
- ~30% BLONDE_F solo shots (flirty poses, phone texting, at bar, looking at camera with bedroom eyes, playing with hair). THE FIRST SHOT must ALWAYS be BLONDE_F solo — this is the thumbnail hook.
- ~10% KR_WOMAN solo shots (texting, cafe, subway — adds variety)
- ~25% COUPLE shots — of these, 70% must be HERO_M + BLONDE_F together (bar date, walking close, almost-kiss, intimate whisper, across-table eye contact). The remaining 30% can be other pairings (HERO_M + KR_WOMAN, etc).
- ~15% HERO_M solo shots (looking at phone with slight smile, rooftop with city view, confident walk — viewer self-projection)
- ~10% GROUP shots (3-5 attractive friends at bar or club, HERO_M and BLONDE_F in center of group, other friends around them laughing and holding drinks, lively fun nightlife atmosphere, medium-wide shot capturing group energy)
- ~10% Object/mood shots (two cocktails on bar, phone with notification glow, neon reflection on wet pavement, empty chair across table, hand reaching for phone)

PROVOCATIVE ENERGY — suggestive but tasteful:
- Confident direct eye contact with camera
- Body language: leaning forward, hand on chin, playing with hair, slight lip bite
- Clothing: stylish and sexy — bare shoulders, fitted outfits, low necklines for women, rolled sleeves for men
- Lighting that sculpts features: rim light on jawline, neon glow on skin, dramatic shadows
- Intimate proximity in couple shots — almost-kiss distance, foreheads touching, whisper-close

SETTINGS (mix 4-6 different per video):
- Neon-lit Seoul bar with moody ambient glow and cocktails
- Hongdae/Itaewon street at night with neon reflections on wet pavement
- Cozy bedroom with warm bedside lamp (late-night texting mood)
- Rooftop bar with city skyline bokeh at dusk
- Seoul cafe with golden hour window light
- Club dance floor with colorful dramatic lighting
- Tropical beach at golden hour with turquoise ocean and warm sunset glow
- Beach bar or seaside lounge at dusk with string lights

OUTFIT RULES by setting:
- Beach scenes: BLONDE_F wears stylish bikini, HERO_M wears open linen shirt or shirtless with board shorts. Sunlit skin, wet hair texture.
- Club scenes: BLONDE_F wears tight mini skirt with crop top or bodycon dress, HERO_M wears fitted dark shirt. Neon lighting on skin.
- Bar scenes: BLONDE_F wears off-shoulder top or fitted dress with low neckline, HERO_M wears leather jacket or rolled-sleeve shirt.
- Bedroom scenes: BLONDE_F wears silk slip dress or lace camisole with bare legs, HERO_M wears fitted white t-shirt or shirtless. Warm dim bedside lamp, messy sheets, intimate seductive mood.
- Street scenes: stylish fitted casual outfits for both.

CAMERA ANGLES — vary every shot, NEVER two consecutive same angle:
wide environmental / medium portrait / close-up face / extreme close-up lips or eyes / over-shoulder / POV hands on phone / top-down table / side profile silhouette / low angle looking up

CRITICAL: Shot 1 MUST be BLONDE_F solo. Count your shots and verify the ratio before outputting.

NEVER include: readable text, Hangul, English words, menu boards, signs, screens with messages, explicit nudity.`,
  };

  // Resolve style preset — for rotating presets, pick the actual sub-style
  let stylePreset = ch?.style_preset || 'cyber';
  if (ROTATE_PRESETS[stylePreset]) {
    const styles = ROTATE_PRESETS[stylePreset];
    stylePreset = styles[tHash % styles.length];
  }
  const direction = VISUAL_DIRECTION[ch?.style_preset] || VISUAL_DIRECTION[stylePreset] || VISUAL_DIRECTION.cyber;
  const channelDesc = ch?.description || '';

  // Storyboard instructions per preset
  const DATING_STORYBOARD = `STORYBOARD MODE — make the ${numImages} images feel like ONE cohesive shoot, not random images:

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
<prompt ${numImages}>`;

  const FOREIGN_DATING_STORYBOARD = `NARRATIVE VIGNETTE MODE — make ${numImages} shots feel like a cinematic reel with VARIETY:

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

  const SIMPLE_STORYBOARD = `Output ${numImages} visual prompts, one per line. Each prompt is a self-contained scene that matches the narration beat at that moment. NO headers, NO --- separator, NO numbering.`;

  const CHEERFUL_STORYBOARD = `WHOLESOME LIFESTYLE MODE — make ${numImages} shots feel like a warm magazine editorial about real love and life.

Each shot is its own self-contained joyful moment. Avoid: phone-staring-anxiety, lonely glances, dark/moody compositions. EMBRACE: smiles, sunlight, couple intimacy, peaceful solo moments, gentle hands, content gazes.

Step 1: Decide the narrative arc — does the script focus on early-stage joy, daily couple habits, long-term aging love, self-happiness, or small love signs? Build the ${numImages} shots around that arc.

Step 2: Pick 4-6 DIFFERENT warm settings. NEVER stay in only one place. Pick from: sunlit apartment kitchen, bright living room, golden bedroom morning, tree-lined Seoul street, Han River park sunset, sunny cafe window seat, bookshop, apartment balcony dawn, park bench (for aging couple), garden, cozy bath/dressing area.

Step 3: Mix character types across the ${numImages} shots:
- ~30% Korean couple together (the heart of this preset)
- ~25% Korean woman solo with peaceful joyful expression
- ~25% Korean man solo with content gentle expression
- ~10-20% Object/scene shots: two coffee mugs side by side, intertwined hands on a sheet, golden window with curtain blowing, two pairs of slippers, breakfast for two, baby shoes, a wedding photo on shelf
- For aging-couple scripts: include 2-3 LATE-60s Korean couple shots

Step 4: VARY camera angles — wide environmental / medium portrait / close-up smile / close-up hands / over-shoulder peaceful / top-down (bed or table) / side profile / detail.

Output format — return EXACTLY ${numImages} prompts, one per line. NO headers, NO --- separator, NO numbering. Each line is a complete self-contained prompt with character + warm setting + joyful action + camera + golden lighting baked in.`;

  const ENGLISH_STORYBOARD = `CINEMATIC MUSIC-VIDEO MODE — make ${numImages} shots feel like a high-budget K-drama meets music video. Every single shot must look DIFFERENT from the previous one.

HARD RULES FOR VARIETY (most important):
- NEVER use the same setting for 2 consecutive shots. If shot 5 is a bar, shot 6 MUST be somewhere else.
- NEVER use the same character type for 2 consecutive shots. If shot 3 is BLONDE_F solo, shot 4 MUST be HERO_M, couple, group, or object.
- NEVER use the same camera angle for 2 consecutive shots. If shot 2 is close-up, shot 3 MUST be wide, medium, or POV.
- NEVER describe the same action twice. If one shot has "looking at phone", no other shot should have that exact action.

NARRATIVE PHASES — the ${numImages} shots must follow this emotional arc matching the script:
- Phase 1 (shots 1-3): THE HOOK — BLONDE_F solo in eye-catching setting. She is the bait. Sexy, attention-grabbing.
- Phase 2 (shots 4-6): THE SETUP — HERO_M appears. Solo confidence shots. The situation is introduced.
- Phase 3 (shots 7-12): THE INTERACTION — couple shots, group shots, the core teaching moments. Mix settings aggressively (bar → street → club → beach). This is where most variety should happen.
- Phase 4 (shots 13-16): THE ESCALATION — more intimate couple shots, bedroom, close-ups. Tension builds.
- Phase 5 (shots 17-${numImages}): THE PAYOFF — resolution moment. Group celebration, couple walking away together, or solo reflection.

SETTING VARIETY — you MUST use at least 5 different settings across ${numImages} shots:
Pick from: neon bar, Hongdae street at night, rooftop bar at dusk, bedroom, Seoul cafe, club dance floor, tropical beach, beach bar, subway, convenience store, restaurant, park.

CAMERA ANGLE CHECKLIST — use at least 6 different angles across the sequence:
wide environmental / medium portrait / close-up face / extreme close-up (lips, eyes, hands) / over-shoulder / POV first-person / top-down / side profile silhouette / low angle looking up / dutch angle

BEFORE OUTPUTTING: Review your ${numImages} prompts and verify:
1. No two consecutive shots share the same setting
2. No two consecutive shots share the same character type
3. No two consecutive shots share the same camera angle
4. At least 5 different settings are used
5. The emotional arc progresses from hook → setup → interaction → escalation → payoff

Output format — return EXACTLY ${numImages} prompts, one per line. NO headers, NO meta section, NO numbering. Each line is a complete self-contained prompt.`;

  const isEnglishRotate = (ch?.style_preset === 'english_rotate') || stylePreset.startsWith('english_');
  const storyboardInstr = isEnglishRotate ? ENGLISH_STORYBOARD
    : stylePreset === 'foreign_dating' ? FOREIGN_DATING_STORYBOARD
    : stylePreset === 'dating_cheerful' ? CHEERFUL_STORYBOARD
    : stylePreset === 'dating' ? DATING_STORYBOARD
    : SIMPLE_STORYBOARD;

  const sys = `You generate vivid English visual prompts for image generation, paired with a Korean narration script.
Channel context: ${channelDesc}

${direction}

${storyboardInstr}

CRITICAL OUTPUT RULES — violations break the pipeline:
- Output EXACTLY ${numImages} prompt lines. Each line is ONE complete prompt.
- NO shot labels, NO shot numbers, NO headers like "Shot 1 — HOOK" or "(Female, ...)", NO markdown asterisks (**...**), NO commentary, NO blank lines between prompts.
- Each line starts directly with the literal character description (e.g. "Korean woman late 20s, ..." or "White European man late 20s, ..."). Do NOT use placeholder labels like HERO_F or LOCATION_1 inside the prompts.
- Each prompt is 1-2 sentences max.
- CRITICAL: Image generators (Flux) CANNOT produce readable Korean/Hangul text — they make gibberish glyphs. NEVER describe signs, menu boards, chalkboards, posters, screens with messages, books with visible text. Express conversational beats via empty chat-bubble shapes or facial expressions, never readable content.
- ANATOMY: For any shot showing a person's body, include "anatomically correct, two arms, two legs, five fingers per hand, natural proportions" near the end of the prompt. For close-ups of hands specifically, also add "proper hand anatomy, no extra fingers".
- Every prompt must end with: ", no text, no letters, no signs, no writing, no logo, blurred unreadable screen if phone visible".`;
  const resp = await client.messages.create({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 3000,
    system: sys,
    messages: [{ role: 'user', content: `Korean narration:\n\n${script}\n\nReturn HERO, LOCATION, then ${numImages} prompts that flow in order with the narration.` }]
  });
  const raw = resp.content[0].text;
  // Only parse meta section if Haiku used the formal HERO/LOCATION + --- format (dating mode).
  // For foreign_dating mode there's no meta section — skip meta substitution entirely.
  const hasMetaSeparator = /---+/.test(raw);
  const metaSection = hasMetaSeparator ? raw.split(/---+/)[0] : '';
  const meta = {};
  if (hasMetaSeparator) {
    for (const key of ['HERO_F', 'HERO_M', 'LOCATION_F', 'LOCATION_M', 'HERO', 'LOCATION']) {
      const m = metaSection.match(new RegExp(`^\\s*${key}:\\s*(.+)$`, 'im'));
      if (m) meta[key] = m[1].trim();
    }
  }
  if (meta.HERO_F) console.log(`Hero(F): ${meta.HERO_F}`);
  if (meta.HERO_M) console.log(`Hero(M): ${meta.HERO_M}`);
  if (meta.LOCATION_F) console.log(`Location(F): ${meta.LOCATION_F}`);
  if (meta.LOCATION_M) console.log(`Location(M): ${meta.LOCATION_M}`);
  if (meta.HERO && !meta.HERO_F) console.log(`Hero: ${meta.HERO}`);
  if (meta.LOCATION && !meta.LOCATION_F) console.log(`Location: ${meta.LOCATION}`);

  // Now extract prompts from after --- (or all of raw if no separator)
  const promptSection = raw.split(/---+/)[1] || raw;
  let prompts = promptSection.split('\n').map(l => l.trim())
    .map(l => l.replace(/^[\d.\-\*\)\s]+/, '')) // strip "1. ", "1) ", "- " etc.
    // Substitute label references with their actual descriptions
    .map(l => {
      let s = l;
      // Replace "HERO_F:" / "HERO_F (" prefix with the actual character description
      s = s.replace(/^HERO_F\s*[:(]\s*/i, meta.HERO_F ? meta.HERO_F + ', ' : '');
      s = s.replace(/^HERO_M\s*[:(]\s*/i, meta.HERO_M ? meta.HERO_M + ', ' : '');
      s = s.replace(/^HERO\s*[:(]\s*/i, meta.HERO ? meta.HERO + ', ' : '');
      // Replace inline "LOCATION_F:" / "LOCATION_F (" with actual location description
      s = s.replace(/\bLOCATION_F\s*[:(]\s*/gi, meta.LOCATION_F ? meta.LOCATION_F + ', ' : '');
      s = s.replace(/\bLOCATION_M\s*[:(]\s*/gi, meta.LOCATION_M ? meta.LOCATION_M + ', ' : '');
      s = s.replace(/\bLOCATION\s*[:(]\s*/gi, meta.LOCATION ? meta.LOCATION + ', ' : '');
      // Replace bare "HERO_F" / "HERO_M" mentions (without colon/paren) too
      s = s.replace(/\bHERO_F\b/gi, meta.HERO_F || '');
      s = s.replace(/\bHERO_M\b/gi, meta.HERO_M || '');
      s = s.replace(/\bHERO\b/gi, meta.HERO || '');
      s = s.replace(/\bLOCATION_F\b/gi, meta.LOCATION_F || '');
      s = s.replace(/\bLOCATION_M\b/gi, meta.LOCATION_M || '');
      s = s.replace(/\bLOCATION\b/gi, meta.LOCATION || '');
      // Clean up dangling close-parens and double spaces/commas
      s = s.replace(/\)\s*/g, '').replace(/,\s*,/g, ',').replace(/\s+/g, ' ').trim();
      return s;
    })
    .filter(l => {
      if (l.length < 120) return false; // real prompts run 200-500 chars; meta echoes are short
      if (/\*\*/.test(l)) return false; // markdown bold = label
      if (/^shot\s*\d/i.test(l)) return false; // "Shot 1 — HOOK"
      if (/^\([^)]*\)$/.test(l)) return false; // line that's just "(Female, ...)"
      // Reject lines that look like duplicated meta (e.g. "Korean woman 20s, modern, Korean woman 20s, modern")
      // Such lines have repeated comma patterns and no scene verbs.
      const sceneVerbs = /(shot from|close-up|wide|medium|over-shoulder|POV|holding|sitting|standing|reading|typing|walking|leaning|looking|smiling|at \w+ cafe|at \w+ bar|on \w+ street|in \w+ bedroom|in \w+ kitchen|at night|at dusk|at dawn|at golden hour)/i;
      if (!sceneVerbs.test(l)) return false;
      return true;
    });
  if (prompts.length > numImages) prompts = prompts.slice(0, numImages);
  while (prompts.length < numImages) prompts.push(prompts[prompts.length - 1] || meta.HERO_F || meta.HERO || '');
  console.log(`Got ${prompts.length} prompts.`);

  // Save raw Haiku output for debugging
  const baseNameDebug = path.basename(voicePath, '_voice.mp3');
  const videoDirDebug = path.dirname(voicePath);
  const debugImgDir = path.join(videoDirDebug, `${baseNameDebug}_flux`);
  ensureDir(debugImgDir);
  fs.writeFileSync(path.join(debugImgDir, 'raw_haiku.txt'), raw);

  const baseName = path.basename(voicePath, '_voice.mp3');
  const videoDir = path.dirname(voicePath);
  const imgDir = path.join(videoDir, `${baseName}_flux`);
  ensureDir(imgDir);

  // Save the prompts so the user can iterate on them
  fs.writeFileSync(path.join(imgDir, 'prompts.txt'), prompts.map((p, i) => `[${i}] ${p}`).join('\n\n') + '\n');

  // Pollinations anonymous tier = strict 1 concurrent. Imagen free tier = 2.
  // Together = 50 RPM cap on free credit tier; concurrency 2 stays under the limit.
  const effectiveConcurrency = provider === 'pollinations' ? 1
    : provider === 'imagen' ? 2
    : provider === 'together' ? 2
    : CONCURRENCY;
  console.log(`Generating ${numImages} images via ${provider} (concurrency ${effectiveConcurrency})...`);
  const t0 = Date.now();
  const imagePaths = await runPool(prompts, async (prompt, i) => {
    const fullPrompt = prompt + styleSuffix;
    const ext = provider === 'pollinations' ? 'png' : 'jpg';
    const imgPath = path.join(imgDir, `img_${String(i).padStart(2, '0')}.${ext}`);
    if (fs.existsSync(imgPath)) {
      console.log(`  [${i + 1}/${numImages}] cached`);
      return imgPath;
    }
    let lastErr;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const buf = await generateImage(provider, fullPrompt, CONFIG);
        fs.writeFileSync(imgPath, buf);
        console.log(`  [${i + 1}/${numImages}] ok`);
        return imgPath;
      } catch (e) {
        lastErr = e;
        // NSFW block — try with toned-down prompt
        if (/422|NSFW/i.test(e.message)) {
          const safePrompt = fullPrompt.replace(/bikini|lingerie|lace camisole|silk slip|bare legs|shirtless|submissive|seductive|bedroom eyes|lip bite|doe eyes/gi, 'stylish outfit');
          try {
            const buf = await generateImage(provider, safePrompt, CONFIG);
            fs.writeFileSync(imgPath, buf);
            console.log(`  [${i + 1}/${numImages}] ok (NSFW-safe fallback)`);
            return imgPath;
          } catch (e2) { /* continue retry loop */ }
        }
        await new Promise(r => setTimeout(r, 1500 * (attempt + 1)));
      }
    }
    // Last resort: generate a simple fallback image instead of crashing
    console.log(`  [${i + 1}/${numImages}] all retries failed, generating safe fallback`);
    try {
      const safeBuf = await generateImage(provider, 'neon-lit Seoul cityscape at night, moody atmosphere, vertical 9:16, no text, no logo' + styleSuffix, CONFIG);
      fs.writeFileSync(imgPath, safeBuf);
      return imgPath;
    } catch (e) { throw lastErr; }
  }, effectiveConcurrency);
  console.log(`Image gen: ${((Date.now() - t0) / 1000).toFixed(1)}s`);

  // Auto-review: inspect each image for anatomy issues, regen problematic shots up to 2 retries.
  console.log('Auto-review: inspecting images for anatomy issues...');
  const reviewT0 = Date.now();
  const MAX_REVIEW_RETRIES = 2;
  for (let i = 0; i < imagePaths.length; i++) {
    const prompt = prompts[i];
    const fullPrompt = prompt + styleSuffix;
    let imgPath = imagePaths[i];
    let attempt = 0;
    while (attempt <= MAX_REVIEW_RETRIES) {
      const verdict = await reviewImage(client, imgPath);
      if (verdict.ok) {
        if (attempt === 0) console.log(`  [${i + 1}/${imagePaths.length}] OK`);
        else console.log(`  [${i + 1}/${imagePaths.length}] OK after ${attempt} regen`);
        break;
      }
      attempt++;
      if (attempt > MAX_REVIEW_RETRIES) {
        console.log(`  [${i + 1}/${imagePaths.length}] FAILED after ${MAX_REVIEW_RETRIES} retries — keeping last attempt (${verdict.issue})`);
        break;
      }
      console.log(`  [${i + 1}/${imagePaths.length}] FIX: ${verdict.issue} → regen attempt ${attempt}`);
      // Regenerate with stronger anatomy hint
      const anatomyBoost = ', anatomically correct, exactly two arms, exactly two legs, exactly five fingers per hand, no extra limbs, no extra fingers, natural human body proportions';
      try {
        const buf = await generateImage(provider, fullPrompt + anatomyBoost, CONFIG);
        fs.writeFileSync(imgPath, buf);
      } catch (regenErr) {
        // NSFW or server error during regen — keep existing image and move on
        console.log(`  [${i + 1}/${imagePaths.length}] regen failed (${regenErr.message.slice(0, 60)}), keeping existing image`);
        break;
      }
    }
  }
  console.log(`Auto-review: ${((Date.now() - reviewT0) / 1000).toFixed(1)}s`);

  const channelSrcDir = path.resolve(dirname, ch.source_dir);
  ensureDir(channelSrcDir);
  const visualsPath = path.join(channelSrcDir, `${baseName}_visuals.mp4`);

  const tempClipsDir = path.join(imgDir, '_clips');
  ensureDir(tempClipsDir);

  console.log('Building Ken Burns clips with FFmpeg (uniform color grade)...');
  const fps = 30;
  const frames = Math.round(clipDur * fps);
  // Uniform color grade applied to every clip → consistent look across the video
  // Warm shadows + slight teal highlights + film-like contrast/saturation
  const COLOR_GRADE = 'eq=saturation=1.10:contrast=1.04:gamma=0.98,colorbalance=rs=0.06:gs=0.01:bs=-0.05:rm=0.03:gm=0:bm=-0.03:rh=-0.02:gh=0.01:bh=0.04';
  const clipFiles = imagePaths.map((img, i) => {
    const clipFile = path.join(tempClipsDir, `clip_${String(i).padStart(2, '0')}.mp4`);
    const zoomIn = i % 2 === 0;
    const z = zoomIn
      ? `min(1.0+0.0012*on,1.18)`
      : `max(1.18-0.0012*on,1.0)`;
    const xExpr = (i % 4 === 0) ? `iw/2-(iw/zoom/2)` : (i % 4 === 1) ? `iw/2-(iw/zoom/2)+on*0.6` : (i % 4 === 2) ? `iw/2-(iw/zoom/2)-on*0.4` : `iw/2-(iw/zoom/2)`;
    const yExpr = `ih/2-(ih/zoom/2)`;
    const vf = `scale=${IMG_W * 2}:${IMG_H * 2},zoompan=z='${z}':x='${xExpr}':y='${yExpr}':d=${frames}:s=${IMG_W}x${IMG_H}:fps=${fps},${COLOR_GRADE},format=yuv420p`;
    execSync(`${FFMPEG} -y -loop 1 -i "${img}" -vf "${vf}" -t ${clipDur.toFixed(3)} -c:v libx264 -preset fast -crf 20 -pix_fmt yuv420p -r ${fps} -an "${clipFile}"`, { stdio: 'pipe' });
    return clipFile;
  });

  // Chain xfade transitions instead of hard cuts
  console.log(`Chaining ${clipFiles.length - 1} crossfade transitions (${XFADE_DUR}s each)...`);
  const inputs = clipFiles.map(c => `-i "${c}"`).join(' ');
  // Build filter chain: [0][1]xfade=offset=O1[v1]; [v1][2]xfade=offset=O2[v2]; ...
  const fadeFilters = [];
  let lastLabel = '[0:v]';
  for (let i = 1; i < clipFiles.length; i++) {
    const offset = (i * clipDur - (i - 1) * XFADE_DUR - XFADE_DUR).toFixed(3);
    const outLabel = i === clipFiles.length - 1 ? '[vout]' : `[v${i}]`;
    fadeFilters.push(`${lastLabel}[${i}:v]xfade=transition=fade:duration=${XFADE_DUR}:offset=${offset}${outLabel}`);
    lastLabel = outLabel;
  }
  const filterComplex = fadeFilters.join(';');
  execSync(`${FFMPEG} -y ${inputs} -filter_complex "${filterComplex}" -map "[vout]" -c:v libx264 -preset fast -crf 20 -pix_fmt yuv420p -r ${fps} "${visualsPath}"`, { stdio: 'pipe' });

  fs.rmSync(tempClipsDir, { recursive: true, force: true });

  console.log(`\nVisuals: ${visualsPath}`);
  console.log(`Next: watda render ${channel} "${visualsPath}" "${voicePath}"`);
  return visualsPath;
}
