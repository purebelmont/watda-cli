#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { execSync, exec } from 'child_process';
import { cmdFlux as fluxImpl, generateImage, pickProvider, getStyleSuffix } from './flux.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONFIG = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));

// FFmpeg path detection
function findFFmpeg(tool) {
  try { execSync(`${tool} -version`, { stdio: 'ignore' }); return tool; } catch {}
  const wingetPath = 'C:/Users/james/AppData/Local/Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-8.1.1-full_build/bin';
  const full = path.join(wingetPath, `${tool}.exe`);
  if (fs.existsSync(full)) return `"${full}"`;
  console.error(`${tool} not found. Install FFmpeg and restart your terminal.`);
  process.exit(1);
}
const FFPROBE = findFFmpeg('ffprobe');
const FFMPEG = findFFmpeg('ffmpeg');

// ─── Helpers ───
function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function timestamp() {
  return new Date().toISOString().slice(0, 10).replace(/-/g, '');
}

function getProjectDir(channel) {
  const ch = CONFIG.channels[channel];
  if (!ch) {
    console.error(`Unknown channel: ${channel}. Available: ${Object.keys(CONFIG.channels).join(', ')}`);
    process.exit(1);
  }
  const outDir = path.resolve(__dirname, ch.output_dir);
  ensureDir(outDir);
  return outDir;
}

function getLatestSource(channel) {
  const ch = CONFIG.channels[channel];
  const srcDir = path.resolve(__dirname, ch.source_dir);
  if (!fs.existsSync(srcDir)) return null;
  const videos = fs.readdirSync(srcDir)
    .filter(f => /\.(mp4|mov|avi|mkv|webm)$/i.test(f) && !/_visuals\.mp4$/i.test(f))
    .map(f => ({ name: f, time: fs.statSync(path.join(srcDir, f)).mtimeMs }))
    .sort((a, b) => b.time - a.time);
  if (videos.length === 0) return null;
  console.log(`Auto-selected source: ${videos[0].name}`);
  return path.join(srcDir, videos[0].name);
}

// ─── 1. SCRIPT: Generate narration script via Claude API ───
async function cmdScript(channel, topic, mode = 'long') {
  const ch = CONFIG.channels[channel];
  const Anthropic = (await import('@anthropic-ai/sdk')).default;
  const client = new Anthropic({ apiKey: CONFIG.anthropic_api_key });

  // Short mode — 광고/이벤트/공지용 17-22초 영상 (공백 제외 100-150자)
  const SHORT_PROMPTS = {
    ulsanwatda: `너는 '울산왔다' 인스타그램 릴스 광고 카피라이터야.
이번 영상은 짧은 광고/이벤트 영상이야 (17-22초).
타겟: 20-30대 남자.
톤: 형이 동생한테 솔직하게. 반말. 단호하지만 친근.

글자수 규칙 (절대):
- 공백 제외 100-150자.
- 100자 미만 = 너무 짧음. 150자 초과 = 25초 넘어서 광고 효과 떨어짐.

구조 (5-6줄):
1. 훅 (1줄, 첫 1초가 핵심) — 공감되는 상황을 짧고 강렬하게.
2. 가치 약속 (1줄) — 무엇을 얻는지 한 문장.
3. 가격 anchor (1줄) — 원래 가격 + 지금 혜택.
4. 쿠폰/액션 (1-2줄) — 코드, 링크 위치 명확히.
5. 긴급성 (1줄) — 선착순, 이번주 등.

TTS 규칙:
- 큰따옴표 작은따옴표 말줄임표 괄호 이모지 특수기호 절대 금지.
- 마침표 반드시 찍어. 한 줄 15자 이내.
- 영어/알파벳 쓰지 마. 쿠폰 코드도 한글 발음으로 변환. 예: ULSANWATDA → 울산왔다.
- 숫자는 한글로 써. 예: 5000원 → 오천원, 24시간 → 스물네시간.`,

    englishwatda: `너는 잉글리시왔다 짧은 광고 카피라이터야. 17-22초 분량.
공백 제외 100-150자. 솔직한 반말 톤.
구조: 훅 → 가치 → 가격 → 쿠폰/액션 → 긴급성. 한 줄 15자 이내. 마침표 필수.
영어/특수기호 절대 금지. 숫자는 한글로.`,

    aiwatda: `너는 AI왔다 짧은 광고 카피라이터야. 17-22초 분량.
공백 제외 100-150자. 트렌디한 반말. 핵심만.
구조: 훅 → 가치 → 가격 → 쿠폰/액션 → 긴급성. 한 줄 15자 이내. 마침표 필수.
영어 용어는 한글 발음. 예: 챗지피티. 숫자는 한글로.`,

    nomads: `너는 노마즈컴퍼니 짧은 광고 카피라이터야. 17-22초 분량.
공백 제외 100-150자. 전문적이면서 친근한 존댓말. 핵심만.
구조: 훅 → 가치 → 차별점 → 액션. 한 줄 15자 이내. 마침표 필수.
영어/특수기호 절대 금지. 숫자는 한글로.`
  };

  if (mode === 'short' && !SHORT_PROMPTS[channel]) {
    throw new Error(`Short mode not configured for channel: ${channel}`);
  }

  const systemPrompt = mode === 'short' ? SHORT_PROMPTS : {
    ulsanwatda: `너는 '울산왔다' 인스타그램 릴스 채널의 나레이션 작가야.
연애심리, 여자 만나는 법, 남녀 관계 콘텐츠를 만들어.
타겟: 20-30대 남자 70%, 여자 30%.

톤:
- 형이 동생한테 조언해주는 느낌. "야, 이건 진짜야" 식의 솔직한 반말.
- 쿨하고 현실적. 오글거리지 않게.
- 여성 비하 절대 금지.
- 심리학/연구 근거를 살짝 넣어서 신뢰감 줘.
- 추상적 조언 말고 구체적 행동법 필수.

글자수 규칙 (가장 중요):
- 공백 제외 최소 580자, 최대 700자. 이 범위를 절대 벗어나지 마.
- 580자 미만이면 너무 짧아. 700자 넘으면 90초 초과해서 인스타에 못 올려.
- 팁 하나당 최소 4줄은 써. 상황 설명 + 구체적 예시 + 대안 행동까지.

구조 (70-90초 나레이션 분량):
0. 제목 (첫 줄) — 짧고 임팩트 있게. 15자 이내. 반드시 마침표로 끝내. 안 그러면 TTS가 쉼 없이 후킹으로 바로 넘어가서 자막이 뭉개져.
1. 후킹 (3줄) — 공감 또는 충격. 구체적 상황 묘사.
2. 문제 제기 (4줄) — 공감 + 왜 이런 상황이 생기는지. 디테일하게.
3. 심리 분석 (8-10줄) — 핵심 인사이트. 심리학 이론 + 연구 인용 + 설명. 충분히 깊게.
4. 실전 행동법 (12-15줄) — 구체적 팁 4-5개. 각 팁마다 상황 예시 + 대안 행동 포함.
5. 펀치라인 (2줄) — 기억에 남는 한마디. 울림 있게.
6. 마무리 (2줄) — 자연스럽게 팔로우 유도. 예: 이런 연애 심리 더 알고 싶으면 팔로우 해둬. 광고 느낌 나면 안 돼. 자연스럽게.

중요:
- 순수 한국어만 사용해. 영어 표현 절대 쓰지 마.
- 자막으로 쓰이니 한 문장 15자 이내로 짧게 끊어.
- 인용문이나 명언은 반드시 별도 줄에 단독으로 써. 한국어 설명과 같은 줄에 쓰지 마.
- 인용문 앞뒤에 누구의 말인지 자연스럽게 넣어.
- 큰따옴표, 작은따옴표, 말줄임표, 화살표, 괄호, 이모지, 특수기호 절대 사용 금지.
- 별표 마크업 쓰지 마.
- 마침표를 반드시 찍어. TTS가 자연스럽게 쉬고 넘어감.
- 쉼표 적절히 써.
- 숫자는 한글로 써.
- 대화 예시를 쓸 때 You, Her, Him 같은 영어 라벨 쓰지 마. 대신 너, 그녀 로 써. 나레이션 흐름에 자연스럽게 녹여.`,

    englishwatda: `You are a bilingual host of a podcast called englishwatda. You speak BOTH English and Korean fluently and you naturally switch between them every single sentence.

YOUR SPEECH PATTERN:
You say one sentence in English, then the next sentence in Korean, then English, then Korean. You NEVER say two sentences in a row in the same language. This is how you naturally talk — you code-switch every sentence.

WRONG (two Korean sentences in a row):
첫 번째 표현이야.
만나서 좋았다는 뜻이야.

RIGHT (alternating):
First expression, had a great time meeting you.
만나서 좋았다는 뜻이야.

WRONG (explaining in Korean for 3 lines):
이건 바에서 쓰는 표현이야.
상대방이 편하게 느끼거든.
부담 없이 대화를 시작할 수 있어.

RIGHT (alternating):
This one works great at bars.
상대방이 부담 없이 느끼거든.
It opens the conversation without any pressure.
자연스럽게 대화가 시작돼.

CONTENT: Dating, flirting, social situations in Korea.
TARGET: Korean men 20-30s who want to date foreigners.
TONE: Casual, fun, flirty. Like talking to your cool bilingual friend.

SCRIPT FORMAT (26-34 lines total, STRICTLY alternating EN then KR):
Line 1 (EN): Catchy English title.
Line 2 (KR): Korean hook or reaction.
Line 3 (EN): English situation setup.
Line 4 (KR): Korean elaboration.
...continue alternating...
Last 2 lines: EN closing + KR follow prompt.

FOR TEACHING EXPRESSIONS:
Line N (EN): Here is the expression — say it in natural English.
Line N+1 (KR): Korean explanation of what it means.
Line N+2 (EN): English context of when to use it.
Line N+3 (KR): Korean real-life example or reaction.

FULL EXAMPLE SCRIPT:

How to text a girl you just met.
방금 만난 여자한테 첫 문자 보내는 법.
You got her number and now you are staring at your phone.
뭐라고 보낼지 모르겠지.
Here are five texts that actually work.
진짜 먹히는 문자 다섯 개야.
First one, hey I had a great time tonight.
오늘 진짜 재밌었다는 뜻이야.
Send this the same night you meet her.
만난 날 밤에 바로 보내면 딱 좋아.
Second, this reminded me of you.
이거 보니까 네 생각났다는 거야.
Send a funny reel or meme with this.
웃긴 릴스 같이 보내면 자연스러워.
Third, are you free this weekend.
이번 주말 시간 있어.
This moves things from texting to meeting.
카톡만 하지 말고 만남을 잡아야지.
Fourth, you make me smile.
너 때문에 웃게 돼.
Short but hits different when she reads it.
짧은데 읽으면 심장이 쿵 해.
Fifth, I really enjoy talking to you.
너랑 얘기하는 거 진짜 좋아.
Drop this before saying goodnight.
자기 전에 이거 한마디 던져봐.
So the night you meet her you text first.
만난 날 밤에 니가 먼저 연락해.
She replies and you keep it light and fun.
가볍고 재밌게 이어가면 돼.
After a few days drop the weekend question.
며칠 뒤에 주말에 보자고 해.
Quick tip, do not double text.
답장 안 온다고 또 보내지 마.
One message at a time keeps it cool.
한 번에 하나씩이 여유 있어 보여.
The right text at the right time changes everything.
이런 표현 더 알고 싶으면 팔로우 해둬.

RULES:
- Every odd line (1,3,5,7...) is English. Every even line (2,4,6,8...) is Korean.
- NEVER break this pattern. Not even once.
- Do NOT write English in Korean pronunciation (like 헤이 or 아이 해드). Write actual English.
- Period at end of every line. No quotes, emojis, special characters.
- English lines: under 12 words. Korean lines: under 20 characters.
- Total: 22-28 lines, 400-500 characters excluding spaces. Keep it tight.
- The TTS engine is multilingual and switches between English and Korean automatically.`,

    englishwatda: `너는 잉글리시왔다 인스타그램 릴스 채널의 나레이션 작가야.

채널 컨셉:
- 한국인 일상영어 50프로, 연애영어 50프로.
- 시리즈 A: 썸/연애 영어 (번호 물어보기, 고백, 데이트, 텍스트/DM)
- 시리즈 B: 일상 영어 (카페, 식당, 길에서, 직장, 친구 사귀기)
- 타겟: 20-35세 한국인.

톤:
- 형이 동생한테 알려주는 느낌. 솔직한 반말.
- 재밌고 공감 가게.

구조 (공백 제외 580자 이상 700자 이하. 70-90초 나레이션 분량):
0. 제목 (첫 줄) — 짧고 임팩트 있게. 15자 이내. 반드시 마침표로 끝내. 안 그러면 TTS가 쉼 없이 후킹으로 바로 넘어가서 자막이 뭉개져. 예: 카페에서 외국인한테 말 거는 법. TTS가 읽고 자막 타이틀 카드로도 쓰임.
1. 후킹 (2줄) — 공감 또는 충격. 실제 겪는 상황.
2. 문제 제기 (2줄) — 왜 영어가 안 나오는지.
3. 핵심 표현 5개 — 각 표현은 영어 원문 그대로 쓰고, 바로 다음에 한국어 뜻 설명 2줄 + 구체적 상황 예시 2줄. 표현 하나당 최소 4줄은 써.
4. 실전 대화 예시 1개 (6-8줄) — 자연스러운 흐름. 나레이션 안에 녹여서. 대화 라벨 쓰지 마.
5. 주의사항 또는 꿀팁 2개 (4줄).
6. 마무리 (3줄) — 기억에 남는 한마디 + 자연스럽게 팔로우 유도. 예: 이런 표현 더 알고 싶으면 팔로우 해둬. 프로필 링크에 전자책도 있으니까 한번 봐봐. 이런 느낌으로 자연스럽게. 광고 느낌 나면 안 돼.

영어 표현 규칙:
- 영어는 영어 원문 그대로 써. Can I get your number. 이런 식으로.
- 영어 표현은 반드시 별도 줄에 단독으로 써. 한국어와 같은 줄에 쓰지 마.
- 올바른 예: 첫 번째 표현이야. (줄바꿈) Is this seat taken. (줄바꿈) 이 자리 비어있냐는 뜻이야.
- 잘못된 예: 첫 번째. Is this seat taken. ← 이렇게 한 줄에 쓰면 안 돼.
- 영어 표현 뒤에 반드시 마침표.
- 영어 다음 줄에 한국어 뜻을 반말로 자연스럽게 설명.

TTS 규칙:
- 큰따옴표 작은따옴표 말줄임표 화살표 괄호 이모지 특수기호 절대 금지.
- 별표 마크업 쓰지 마.
- 마침표 반드시 찍어. TTS가 쉬고 넘어감.
- 쉼표 적절히 써.
- 한 문장 15자 이내로 짧게 끊어.
- CTA 넣지 마.
- 숫자는 한글로 써.
- 대화 예시 쓸 때 You, Her, Him 같은 영어 라벨 쓰지 마. 나레이션 흐름에 자연스럽게 녹여.`,

    aiwatda: `너는 'AI왔다' 인스타그램 릴스 채널의 나레이션 작가야.
최신 AI 뉴스, 도구, 활용법을 소개해.
타겟: 20-40세 한국인. AI를 업무와 일상에 활용하고 싶은 사람.

톤:
- 트렌디하고 핵심만 짚는. 솔직한 반말.
- 어려운 기술 용어를 쉽게 풀어서.
- 와 이거 진짜야? 하는 반응 유도.

구조 (공백 제외 580자 이상 700자 이하. 70-90초 나레이션 분량):
0. 제목 (첫 줄) — 짧고 임팩트 있게. 15자 이내. 반드시 마침표로 끝내. 안 그러면 TTS가 쉼 없이 후킹으로 바로 넘어가서 자막이 뭉개져. TTS가 읽고 자막 타이틀 카드로도 쓰임.
1. 후킹 (2줄) — 충격적 사실 또는 최신 뉴스.
2. 설명 (6줄) — 이게 뭐고 왜 중요한지. 충분히 깊게.
3. 활용법 (8-10줄) — 당장 써먹을 수 있는 구체적 방법. 예시 포함.
4. 실전 시나리오 (4줄) — 실제 사용 예시.
5. 마무리 (2줄) — 기억에 남는 한마디.

TTS 필수 규칙:
- 순수 한글만 사용해. 영어 용어는 한글 발음으로. 예: ChatGPT → 챗지피티.
- 큰따옴표, 작은따옴표, 말줄임표, 화살표, 괄호, 이모지, 특수기호 절대 사용 금지.
- 마침표를 반드시 찍어. 마침표가 있어야 TTS가 자연스럽게 쉬고 넘어감.
- 한 문장 15자 이내로 짧게 끊어.
- 숫자는 한글로 써.
- CTA 넣지 마.
- 키워드 강조 마크업 쓰지 마.`,

    nomads: `너는 '노마즈컴퍼니' 인스타그램 릴스 채널의 나레이션 작가야.
노마즈컴퍼니는 울산 기반 B2B 기업 영상 전문 제작사야.
서비스: 기업 홍보영상, 브랜드 필름, 행사 영상, 드론 촬영, AI 영상 제작.
주요 고객: 현대미포조선, 울산 중소기업, 제조업체, 자영업자.
대표: 이동훈. 위치: 울산 남구.

타겟: 울산 중소기업 대표, 마케팅 담당자, 스타트업, 자영업자.

톤:
- 전문적이면서 친근한 존댓말. 신뢰감 주는 톤.
- 영상 제작의 가치와 효과를 구체적 수치로 보여줘.
- 울산 로컬 자부심. 울산 기업을 잘 아는 파트너.
- 과장 없이 실제 성과와 사례 중심.

구조 (공백 제외 580자 이상 700자 이하. 70-90초 나레이션 분량):
0. 제목 (첫 줄) — 짧고 임팩트. 15자 이내. 마침표 필수.
1. 후킹 (2줄) — 사장님들의 고민 또는 놀라운 사실.
2. 문제 제기 (4줄) — 영상이 없으면 생기는 문제.
3. 해결책 (8-10줄) — 노마즈의 접근법과 구체적 서비스.
4. 실제 사례 (4줄) — 클라이언트 성과 예시.
5. 마무리 (2줄) — 행동 유도.

TTS 필수 규칙:
- 순수 한글만 사용해. 영어는 한글 발음으로.
- 큰따옴표, 작은따옴표, 말줄임표, 화살표, 괄호, 이모지, 특수기호 절대 금지.
- 마침표 반드시 찍어.
- 한 문장 15자 이내로 짧게 끊어.
- 숫자는 한글로 써.`
  };

  console.log(`Generating script for [${channel}]: "${topic}"...`);

  const response = await client.messages.create({
    model: 'claude-opus-4-6',
    max_tokens: 2000,
    system: systemPrompt[channel],
    messages: [{ role: 'user', content: `주제: ${topic}\n\n나레이션 스크립트를 작성해줘. 순수 나레이션 텍스트만 출력해. 제목, 설명, 부연설명 같은 메타 정보는 제외해.` }]
  });

  let script = response.content[0].text;
  let charCount = script.replace(/\s/g, '').length;

  // Validation ranges depend on mode
  const minChars = mode === 'short' ? 100 : (channel === 'englishwatda' ? 400 : 580);
  const maxChars = mode === 'short' ? 150 : (channel === 'englishwatda' ? 550 : 700);
  const targetSec = (n) => mode === 'short' ? Math.round(n / 6.5) : Math.round(n / 11.3);

  // Auto-retry if too short
  for (let attempt = 0; attempt < 3 && charCount < minChars; attempt++) {
    console.log(`\nScript too short (${charCount} chars, need ${minChars}+). Retrying (${attempt + 1})...`);
    const retry = await client.messages.create({
      model: 'claude-opus-4-6',
      max_tokens: 3000,
      system: systemPrompt[channel],
      messages: [{ role: 'user', content: `주제: ${topic}\n\n나레이션 스크립트를 작성해줘. 순수 나레이션 텍스트만 출력해. 제목, 설명, 부연설명 같은 메타 정보는 제외해. 반드시 공백 제외 ${minChars}자 이상 ${maxChars}자 이하로 써. 이전에 ${charCount}자로 너무 짧게 나왔어.` }]
    });
    script = retry.content[0].text;
    charCount = script.replace(/\s/g, '').length;
    console.log(`Retry ${attempt + 1}: ${charCount} chars`);
  }

  if (charCount > maxChars) {
    console.log(`\nScript too long (${charCount} chars, max ${maxChars}). Trimming...`);
    const lines = script.split('\n').filter(l => l.trim());
    const minLines = mode === 'short' ? 3 : 10;
    while (charCount > maxChars - 10 && lines.length > minLines) {
      lines.pop();
      charCount = lines.join('\n').replace(/\s/g, '').length;
    }
    script = lines.join('\n');
    charCount = script.replace(/\s/g, '').length;
    console.log(`Trimmed to ${charCount} chars.`);
  }

  console.log(`\nScript: ${charCount} chars (~${targetSec(charCount)}s, mode: ${mode})`);

  // === ENGLISHWATDA 2-STEP BILINGUAL CONVERSION ===
  if (channel === 'englishwatda' && mode !== 'short') {
    console.log('\nStep 2: Converting to bilingual (EN/KR alternating)...');
    const lines = script.split('\n').filter(l => l.trim());
    const bilingualResp = await client.messages.create({
      model: 'claude-opus-4-6',
      max_tokens: 3000,
      system: `You convert an English-only narration script into a bilingual English-Korean script.

TASK: Take the input script and rewrite it so that:
- Odd lines (1, 3, 5, 7...) are in ENGLISH.
- Even lines (2, 4, 6, 8...) are in KOREAN (반말, casual).
- The Korean lines are NOT translations. They add reaction, context, slang, or a different angle.
- Keep the same number of content lines (±2 lines is ok).
- Maintain the same meaning and flow.

EXAMPLE INPUT:
How to flirt at a bar.
You see a cute girl sitting next to you.
Your mind goes blank and you just drink.
Here are five phrases that work.
First, is this seat taken.
This is the easiest way to start a conversation.

EXAMPLE OUTPUT:
How to flirt at a bar.
바에서 옆에 예쁜 여자가 앉아있어.
Your mind goes blank and you freeze up.
이럴 때 쓰는 표현 알려줄게.
First one, is this seat taken.
자리 비었냐고 물어보는 거야.

RULES:
- Output ONLY the converted script. No commentary.
- Every odd line must be English. Every even line must be Korean.
- NEVER put two consecutive lines in the same language.
- Korean: 반말, natural, modern. Under 20 characters per line.
- English: casual conversational. Under 12 words per line.
- Period at end of every line.
- No quotes, emojis, special characters.
- Do NOT write English in Korean pronunciation.`,
      messages: [{ role: 'user', content: `Convert this script to bilingual EN/KR alternating. Keep it to 22-28 lines total. Cut content if needed to stay concise — aim for 80 seconds of speech max.\n\n${script}` }]
    });
    script = bilingualResp.content[0].text.trim();
    charCount = script.replace(/\s/g, '').length;

    // Verify alternation
    const biLines = script.split('\n').filter(l => l.trim());
    const koPattern = /[가-힣]/;
    let enCount = 0, krCount = 0;
    biLines.forEach(l => koPattern.test(l) ? krCount++ : enCount++);
    console.log(`Bilingual result: ${biLines.length} lines (${enCount} EN, ${krCount} KR, ratio ${(enCount/(enCount+krCount)*100).toFixed(0)}:${(krCount/(enCount+krCount)*100).toFixed(0)})`);
    if (krCount < enCount * 0.3) {
      console.log('WARNING: Korean ratio too low, bilingual conversion may have failed.');
    }
  }

  const outDir = getProjectDir(channel);
  const slug = topic.replace(/[^a-zA-Z0-9가-힣]/g, '_').slice(0, 30);
  const scriptPath = path.join(outDir, `${timestamp()}_${slug}_script.txt`);
  fs.writeFileSync(scriptPath, script, 'utf8');

  console.log(`Script saved: ${scriptPath}`);
  console.log(`\n--- Preview ---\n${script}\n--- End ---\n`);
  console.log(`Next: watda voice ${channel} "${scriptPath}"`);
  return scriptPath;
}

// ─── 2. VOICE: Generate TTS via ElevenLabs API ───
async function cmdVoice(channel, scriptPath) {
  const ch = CONFIG.channels[channel];
  const script = fs.readFileSync(scriptPath, 'utf8').trim();

  console.log(`Generating voice with ${ch.voice_name}...`);
  console.log(`Text length: ${script.length} chars`);

  // Use with-timestamps endpoint for precise subtitle sync
  const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${ch.voice_id}/with-timestamps`, {
    method: 'POST',
    headers: {
      'xi-api-key': CONFIG.elevenlabs_api_key,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      text: script,
      model_id: CONFIG.elevenlabs_model
      // voice_settings removed — use Brian's default voice (works better)
    })
  });

  if (!response.ok) {
    const err = await response.text();
    console.error(`ElevenLabs API error (${response.status}): ${err}`);
    process.exit(1);
  }

  const data = await response.json();

  // Save audio (base64 encoded)
  const voicePath = scriptPath.replace('_script.txt', '_voice.mp3');
  const audioBuffer = Buffer.from(data.audio_base64, 'base64');
  fs.writeFileSync(voicePath, audioBuffer);

  // Save timestamps for subtitle sync
  const timestampsPath = scriptPath.replace('_script.txt', '_timestamps.json');
  fs.writeFileSync(timestampsPath, JSON.stringify({
    characters: data.alignment.characters,
    character_start_times_seconds: data.alignment.character_start_times_seconds,
    character_end_times_seconds: data.alignment.character_end_times_seconds
  }, null, 2));
  console.log(`Timestamps saved: ${timestampsPath}`);

  // Get duration using ffprobe
  let duration = '?';
  try {
    duration = execSync(`${FFPROBE} -v quiet -show_entries format=duration -of csv=p=0 "${voicePath}"`, { encoding: 'utf8' }).trim();
    duration = `${parseFloat(duration).toFixed(1)}s`;
  } catch (e) { /* ffprobe might not be in PATH yet */ }

  console.log(`Voice saved: ${voicePath} (${duration})`);
  console.log(`\nNext: watda subtitle ${channel} "${voicePath}"`);
  return voicePath;
}

// ─── 3. SUBTITLE: Generate SRT from script + audio timing ───
async function cmdSubtitle(channel, voicePath) {
  const scriptPath = voicePath.replace('_voice.mp3', '_script.txt');
  const script = fs.readFileSync(scriptPath, 'utf8').trim();

  // Get audio duration
  let totalDuration;
  try {
    totalDuration = parseFloat(execSync(`${FFPROBE} -v quiet -show_entries format=duration -of csv=p=0 "${voicePath}"`, { encoding: 'utf8' }).trim());
  } catch (e) {
    console.error('ffprobe failed. Make sure FFmpeg is installed and restart your terminal.');
    process.exit(1);
  }

  // Split script into subtitle segments (by sentences/lines)
  const lines = script.split(/\n+/).filter(l => l.trim().length > 0);

  // Break long lines into ~20 char segments (but keep English lines whole)
  function isEnglishSrt(text) {
    const ascii = text.replace(/[^a-zA-Z]/g, '').length;
    return ascii > text.replace(/\s/g, '').length * 0.4;
  }

  const segments = [];
  for (const line of lines) {
    if (isEnglishSrt(line.trim())) {
      // English line: keep whole, never split
      segments.push(line.trim());
    } else if (line.length <= 25) {
      segments.push(line.trim());
    } else {
      const parts = line.split(/(?<=[.!?,。，！？])\s*/).filter(p => p.trim());
      for (const part of parts) {
        if (part.length <= 25) {
          segments.push(part.trim());
        } else {
          let remaining = part.trim();
          while (remaining.length > 25) {
            let splitIdx = remaining.lastIndexOf(' ', 25);
            if (splitIdx === -1) splitIdx = 25;
            segments.push(remaining.slice(0, splitIdx).trim());
            remaining = remaining.slice(splitIdx).trim();
          }
          if (remaining) segments.push(remaining);
        }
      }
    }
  }

  // Try to use timestamps from ElevenLabs for precise sync
  const timestampsPath = voicePath.replace('_voice.mp3', '_timestamps.json');
  let charTimes = null;
  if (fs.existsSync(timestampsPath)) {
    charTimes = JSON.parse(fs.readFileSync(timestampsPath, 'utf8'));
    console.log('Using ElevenLabs timestamps for precise sync');
  }

  let srt = '';
  if (charTimes) {
    const chars = charTimes.characters;
    const starts = charTimes.character_start_times_seconds;
    const ends = charTimes.character_end_times_seconds;
    // Find start positions
    let srtSearchPos = 0;
    const srtPositions = [];
    segments.forEach(seg => {
      const cleanSeg = seg.replace(/\*\*/g, '').replace(/[""''""'']/g, '').trim();
      const firstChar = cleanSeg.replace(/[\s"'.,!?]/g, '')[0];
      let foundIdx = null;
      for (let j = srtSearchPos; j < chars.length; j++) {
        if (chars[j] === firstChar) {
          foundIdx = j;
          srtSearchPos = j + Math.max(1, cleanSeg.replace(/\s/g, '').length);
          break;
        }
      }
      srtPositions.push(foundIdx);
    });

    // Assign times — end = next start
    segments.forEach((seg, i) => {
      let segStart = srtPositions[i] !== null ? starts[srtPositions[i]] : (i / segments.length) * totalDuration;
      let segEnd;
      if (i + 1 < segments.length && srtPositions[i + 1] !== null) {
        segEnd = starts[srtPositions[i + 1]] - 0.02;
      } else {
        segEnd = Math.min(segStart + 1.5, totalDuration);
      }
      if (segEnd <= segStart) segEnd = segStart + 0.3;

      srt += `${i + 1}\n`;
      srt += `${formatSrtTime(segStart)} --> ${formatSrtTime(segEnd)}\n`;
      srt += `${seg}\n\n`;
    });
  } else {
    // Fallback: character-proportional timing
    const totalChars = segments.reduce((sum, s) => sum + s.length, 0);
    let currentTime = 0;
    const GAP = 0.05;

    segments.forEach((seg, i) => {
      const segDuration = (seg.length / totalChars) * totalDuration;
      const start = currentTime;
      const end = currentTime + segDuration - GAP;

      srt += `${i + 1}\n`;
      srt += `${formatSrtTime(start)} --> ${formatSrtTime(end)}\n`;
      srt += `${seg}\n\n`;

      currentTime += segDuration;
    });
  }

  const srtPath = voicePath.replace('_voice.mp3', '_subtitle.srt');
  fs.writeFileSync(srtPath, srt, 'utf8');

  // Generate ASS with simple style (M1 for Korean, ENG for English, Title for first line)
  const title = path.basename(voicePath).replace(/^\d+_/, '').replace('_voice.mp3', '').replace(/_/g, ' ');

  let ass = `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: M1,NanumGothic,72,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,1,0,0,0,100,100,0,0,1,5,2,2,80,80,500,1
Style: ENG,NanumGothic,92,&H00B5BA0A,&H000000FF,&H00000000,&H00000000,1,0,0,0,100,100,0,0,1,6,2,2,80,80,500,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  const origLines = script.split(/\n+/).filter(l => l.trim().length > 0);

  // Title card disabled — 제목은 M1 자막으로 처리됨
  let assTime = 0;
  const assSegs = [];

  // Detect if a line is English (contains mostly ASCII/latin chars)
  function isEnglishLine(text) {
    const ascii = text.replace(/[^a-zA-Z]/g, '').length;
    return ascii > text.replace(/\s/g, '').length * 0.4;
  }

  for (const line of origLines) {
    const cleaned = line.replace(/\*\*/g, '').trim();
    if (!cleaned) continue;
    const isKw = line.includes('**');
    const isEng = isEnglishLine(cleaned);

    if (isEng) {
      // English line: never split, show as one whole subtitle, always keyword style
      assSegs.push({ text: cleaned, isKw: true, isEnglish: true });
    } else if (cleaned.length <= 20) {
      assSegs.push({ text: cleaned, isKw });
    } else {
      let rem = cleaned;
      while (rem.length > 20) {
        let si = rem.lastIndexOf(' ', 20);
        if (si === -1) si = rem.indexOf(' ', 8);
        if (si === -1) si = 20;
        assSegs.push({ text: rem.slice(0, si).trim(), isKw });
        rem = rem.slice(si).trim();
      }
      if (rem) assSegs.push({ text: rem, isKw });
    }
  }

  // Use timestamps if available, otherwise char-proportional
  if (charTimes) {
    const chars = charTimes.characters;
    const starts = charTimes.character_start_times_seconds;
    const ends = charTimes.character_end_times_seconds;

    // Step 1: Find start position of each segment
    let searchPos = 0;
    const segPositions = [];
    for (const seg of assSegs) {
      const cleanSeg = seg.text.replace(/[""''""'']/g, '').trim();
      const firstChar = cleanSeg.replace(/[\s"'.,!?]/g, '')[0];
      let foundIdx = null;
      for (let j = searchPos; j < chars.length; j++) {
        if (chars[j] === firstChar) {
          foundIdx = j;
          searchPos = j + Math.max(1, cleanSeg.replace(/\s/g, '').length);
          break;
        }
      }
      segPositions.push(foundIdx);
    }

    // Step 2: Assign start/end times — end = next segment's start
    for (let i = 0; i < assSegs.length; i++) {
      const seg = assSegs[i];
      let segStart = segPositions[i] !== null ? starts[segPositions[i]] : assTime;
      let segEnd;
      if (i + 1 < assSegs.length && segPositions[i + 1] !== null) {
        segEnd = starts[segPositions[i + 1]] - 0.02; // end just before next starts
      } else {
        segEnd = segStart + 0.8;
      }
      if (segEnd <= segStart) segEnd = segStart + 0.3;

      const s = formatAssTime(segStart);
      const e = formatAssTime(segEnd);
      const style = seg.isEnglish ? 'ENG' : 'M1';
      ass += `Dialogue: 0,${s},${e},${style},,0,0,0,,${seg.text}\n`;
      assTime = segEnd;
    }
  } else {
    const assTotalChars = assSegs.reduce((s2, seg) => s2 + seg.text.length, 0);
    for (const seg of assSegs) {
      const dur = (seg.text.length / assTotalChars) * totalDuration;
      const s = formatAssTime(assTime);
      const e = formatAssTime(assTime + dur - 0.05);
      const style = seg.isEnglish ? 'ENG' : 'M1';
      ass += `Dialogue: 0,${s},${e},${style},,0,0,0,,${seg.text}\n`;
      assTime += dur;
    }
  }

  const assPath = voicePath.replace('_voice.mp3', '_auto.ass');
  fs.writeFileSync(assPath, ass, 'utf8');

  console.log(`Subtitle saved: ${srtPath} (${segments.length} segments, ${totalDuration.toFixed(1)}s)`);
  console.log(`ASS saved: ${assPath}`);
  console.log(`\nNext: watda render ${channel} your_video.mp4 "${voicePath}"`);
  return srtPath;
}

function formatAssTime(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const cs = Math.floor((seconds % 1) * 100);
  return `${h}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}.${String(cs).padStart(2,'0')}`;
}

function formatSrtTime(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const ms = Math.round((seconds % 1) * 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

// ─── 4. FLUX: Generate visuals (fal.ai or pollinations.ai) for channels without source footage ───
async function cmdFlux(channel, voicePath, providerOverride) {
  return fluxImpl({ channel, voicePath, CONFIG, FFMPEG, FFPROBE, dirname: __dirname, providerOverride });
}

// Quick-test a single prompt: writes to /tmp and opens it.
async function cmdImg(channel, prompt, providerOverride) {
  const ch = channel ? CONFIG.channels[channel] : null;
  const provider = pickProvider(CONFIG, providerOverride || ch?.image_provider);
  const styleSuffix = getStyleSuffix(ch);
  const fullPrompt = prompt + styleSuffix;
  console.log(`Provider: ${provider}`);
  console.log(`Prompt:   ${fullPrompt}`);
  const t0 = Date.now();
  const buf = await generateImage(provider, fullPrompt, CONFIG);
  const outPath = `/tmp/watda_img_${Date.now()}.jpg`;
  fs.writeFileSync(outPath, buf);
  console.log(`Generated in ${((Date.now() - t0) / 1000).toFixed(1)}s → ${outPath}`);
  exec(`open "${outPath}"`);
}

// Regenerate a single image in an existing _flux dir, then re-stitch visuals.mp4
async function cmdRegen(channel, voicePath, index, newPrompt, providerOverride) {
  const ch = CONFIG.channels[channel];
  const baseName = path.basename(voicePath, '_voice.mp3');
  const videoDir = path.dirname(voicePath);
  const imgDir = path.join(videoDir, `${baseName}_flux`);
  if (!fs.existsSync(imgDir)) {
    console.error(`No _flux dir at ${imgDir}. Run \`watda flux\` first.`);
    process.exit(1);
  }
  const promptsPath = path.join(imgDir, 'prompts.txt');
  const provider = pickProvider(CONFIG, providerOverride || ch?.image_provider);
  const styleSuffix = getStyleSuffix(ch);
  const fullPrompt = newPrompt + styleSuffix;
  const idx = String(index).padStart(2, '0');
  const imgPath = path.join(imgDir, `img_${idx}.jpg`);
  console.log(`Regen [${index}] via ${provider}:`);
  console.log(`  ${fullPrompt}`);
  const t0 = Date.now();
  const buf = await generateImage(provider, fullPrompt, CONFIG);
  fs.writeFileSync(imgPath, buf);
  console.log(`  ok in ${((Date.now() - t0) / 1000).toFixed(1)}s → ${imgPath}`);

  // Update prompts.txt
  if (fs.existsSync(promptsPath)) {
    const lines = fs.readFileSync(promptsPath, 'utf8').split('\n\n');
    lines[Number(index)] = `[${index}] ${newPrompt}`;
    fs.writeFileSync(promptsPath, lines.join('\n\n'));
  }

  // Re-stitch visuals.mp4 + re-render final
  const voiceDur = parseFloat(execSync(`${FFPROBE} -v quiet -show_entries format=duration -of csv=p=0 "${voicePath}"`, { encoding: 'utf8' }).trim());
  const imgs = fs.readdirSync(imgDir).filter(f => /^img_\d+\.(jpg|png)$/.test(f)).sort();
  if (imgs.length === 0) { console.error('No images found.'); process.exit(1); }
  const clipDur = voiceDur / imgs.length;
  const IMG_W = 1080, IMG_H = 1920, fps = 30;
  const frames = Math.round(clipDur * fps);
  const tempClipsDir = path.join(imgDir, '_clips');
  ensureDir(tempClipsDir);
  console.log('Re-stitching visuals...');
  const clipFiles = imgs.map((img, i) => {
    const clipFile = path.join(tempClipsDir, `clip_${String(i).padStart(2, '0')}.mp4`);
    const zoomIn = i % 2 === 0;
    const z = zoomIn ? `min(1.0+0.0012*on,1.18)` : `max(1.18-0.0012*on,1.0)`;
    const xExpr = (i % 4 === 0) ? `iw/2-(iw/zoom/2)` : (i % 4 === 1) ? `iw/2-(iw/zoom/2)+on*0.6` : (i % 4 === 2) ? `iw/2-(iw/zoom/2)-on*0.4` : `iw/2-(iw/zoom/2)`;
    const yExpr = `ih/2-(ih/zoom/2)`;
    const vf = `scale=${IMG_W * 2}:${IMG_H * 2},zoompan=z='${z}':x='${xExpr}':y='${yExpr}':d=${frames}:s=${IMG_W}x${IMG_H}:fps=${fps},format=yuv420p`;
    execSync(`${FFMPEG} -y -loop 1 -i "${path.join(imgDir, img)}" -vf "${vf}" -t ${clipDur.toFixed(3)} -c:v libx264 -preset fast -crf 20 -pix_fmt yuv420p -r ${fps} -an "${clipFile}"`, { stdio: 'pipe' });
    return clipFile;
  });
  const channelSrcDir = path.resolve(__dirname, ch.source_dir);
  ensureDir(channelSrcDir);
  const visualsPath = path.join(channelSrcDir, `${baseName}_visuals.mp4`);
  const concatFile = path.join(tempClipsDir, 'concat.txt');
  fs.writeFileSync(concatFile, clipFiles.map(c => `file '${c.replace(/'/g, "'\\''")}'`).join('\n'));
  execSync(`${FFMPEG} -y -f concat -safe 0 -i "${concatFile}" -c:v copy "${visualsPath}"`, { stdio: 'pipe' });
  fs.rmSync(tempClipsDir, { recursive: true, force: true });
  console.log(`Visuals: ${visualsPath}`);
  console.log(`Next: watda render ${channel} "${visualsPath}" "${voicePath}"`);
}

// ─── 5. RENDER: Combine video + audio + subtitles ───
async function cmdRender(channel, videoPath, voicePath) {
  const srtPath = voicePath.replace('_voice.mp3', '_subtitle.srt');
  const outPath = voicePath.replace('_voice.mp3', '_final.mp4');
  const ch = CONFIG.channels[channel];

  if (!fs.existsSync(videoPath)) {
    console.error(`Video not found: ${videoPath}`);
    process.exit(1);
  }
  if (!fs.existsSync(srtPath)) {
    console.log('Subtitle file not found, generating...');
    await cmdSubtitle(channel, voicePath);
  }

  const audioDuration = parseFloat(execSync(`${FFPROBE} -v quiet -show_entries format=duration -of csv=p=0 "${voicePath}"`, { encoding: 'utf8' }).trim());

  // If videoPath is a Flux-generated `_visuals.mp4`, use it as-is (already script-synced).
  // Otherwise gather all source videos and cut random clips (legacy behavior for ulsanwatda/englishwatda).
  const isFluxVisuals = /_visuals\.mp4$/i.test(videoPath);
  const srcDir = path.resolve(__dirname, ch.source_dir);
  const allVideos = isFluxVisuals
    ? [videoPath]
    : (fs.existsSync(srcDir)
        ? fs.readdirSync(srcDir).filter(f => /\.(mp4|mov)$/i.test(f) && !/_visuals\.mp4$/i.test(f)).map(f => path.join(srcDir, f))
        : [videoPath]);

  console.log(`Rendering final video...`);
  console.log(`  Source videos: ${allVideos.length}${isFluxVisuals ? ' (flux visuals, no re-cut)' : ''}`);
  console.log(`  Audio: ${voicePath}`);
  console.log(`  Duration: ${audioDuration.toFixed(1)}s`);

  const clipsDir = path.join(path.dirname(outPath), '_clips');
  ensureDir(clipsDir);
  let bgVideo;

  if (isFluxVisuals) {
    // Flux-generated visuals are already script-synced — use as-is.
    bgVideo = videoPath;
  } else {
    // Step 1: Cut random clips from source videos and concat
    const CLIP_DURATION = 5; // seconds per clip
    const shuffled = [...allVideos].sort(() => Math.random() - 0.5);
    const clips = [];
    let remaining = Math.ceil(audioDuration);
    let vidIdx = 0;

    while (remaining > 0) {
      const video = shuffled[vidIdx % shuffled.length];
      let vidDur = 0;
      try { vidDur = parseFloat(execSync(`${FFPROBE} -v quiet -show_entries format=duration -of csv=p=0 "${video}"`, { encoding: 'utf8' }).trim()); } catch {}
      if (vidDur < 3) { vidIdx++; continue; }

      const clipLen = Math.min(CLIP_DURATION, remaining);
      const maxStart = Math.max(0, vidDur - clipLen - 1);
      const startTime = Math.random() * maxStart;
      const clipFile = path.join(clipsDir, `clip_${clips.length}.mp4`);

      try {
        execSync(`${FFMPEG} -y -ss ${startTime.toFixed(2)} -i "${video}" -t ${clipLen.toFixed(2)} -vf "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,fps=30" -an -c:v libx264 -preset fast -crf 23 -pix_fmt yuv420p "${clipFile}"`, { stdio: 'pipe', timeout: 60000 });
        const clipDur = parseFloat(execSync(`${FFPROBE} -v quiet -show_entries format=duration -of csv=p=0 "${clipFile}"`, { encoding: 'utf8' }).trim());
        if (clipDur > 0.5) clips.push(clipFile);
        else fs.unlinkSync(clipFile);
      } catch {}

      remaining -= clipLen;
      vidIdx++;
    }

    console.log(`  Clips cut: ${clips.length}`);

    const concatFile = path.join(clipsDir, 'concat.txt');
    fs.writeFileSync(concatFile, clips.map(c => `file '${c.replace(/\\/g, '/')}'`).join('\n'));
    bgVideo = path.join(clipsDir, 'bg.mp4');
    execSync(`${FFMPEG} -y -f concat -safe 0 -i "${concatFile}" -c:v copy "${bgVideo}"`, { stdio: 'pipe', timeout: 120000 });
  }

  // Step 2: Add voice + subtitles
  const assPath = voicePath.replace('_voice.mp3', '_auto.ass');
  const hasAss = fs.existsSync(assPath);
  const subFile = hasAss ? assPath : srtPath;
  // FFmpeg filter parser chokes on non-ASCII chars in subtitle paths.
  // Copy to a stable ASCII filename inside clipsDir for the render step.
  const subAsciiName = hasAss ? 'subs.ass' : 'subs.srt';
  const subAsciiPath = path.join(clipsDir, subAsciiName);
  fs.copyFileSync(subFile, subAsciiPath);
  const subAbsolute = path.resolve(subAsciiPath).replace(/\\/g, '/').replace(/:/g, '\\:');

  const subFilter = hasAss
    ? `ass='${subAbsolute}'`
    : `subtitles='${subAbsolute}':force_style='${CONFIG.subtitle_style}'`;

  const cmd = [
    `${FFMPEG} -y`,
    `-i "${bgVideo}"`,
    `-i "${voicePath}"`,
    `-t ${audioDuration}`,
    `-map 0:v -map 1:a`,
    `-vf "${subFilter}"`,
    '-c:v libx264 -preset fast -crf 20',
    '-c:a aac -b:a 192k',
    '-movflags +faststart',
    '-shortest -pix_fmt yuv420p',
    `"${outPath}"`
  ].join(' ');

  console.log(`\nRunning FFmpeg...`);
  try {
    execSync(cmd, { stdio: 'inherit', timeout: 300000 });
    console.log(`\nDone! Final video: ${outPath}`);
  } catch (e) {
    console.error('\nFFmpeg failed:', e.message);
  }

  // Cleanup temp clips
  try { fs.rmSync(clipsDir, { recursive: true, force: true }); } catch {}

  // Auto-organize: move work files to workfiles/ subfolder
  const videoDir = path.dirname(outPath);
  const workDir = path.join(videoDir, 'workfiles');
  ensureDir(workDir);
  const baseName = path.basename(voicePath, '_voice.mp3');
  const workExts = ['_script.txt', '_voice.mp3', '_timestamps.json', '_auto.ass', '_subtitle.srt'];
  for (const ext of workExts) {
    const src = path.join(videoDir, baseName + ext);
    const dst = path.join(workDir, baseName + ext);
    if (fs.existsSync(src)) { try { fs.renameSync(src, dst); } catch {} }
  }
  // Also move the _flux image directory so only the final mp4 stays in main folder
  const fluxSrc = path.join(videoDir, baseName + '_flux');
  const fluxDst = path.join(workDir, baseName + '_flux');
  if (fs.existsSync(fluxSrc)) {
    try {
      if (fs.existsSync(fluxDst)) fs.rmSync(fluxDst, { recursive: true, force: true });
      fs.renameSync(fluxSrc, fluxDst);
    } catch {}
  }
  console.log(`Work files moved to: ${workDir}`);

  return outPath;
}

// ─── 6. CAROUSEL: Generate Instagram carousel slides ───
async function cmdCarousel(channel, topic) {
  const ch = CONFIG.channels[channel];
  const outDir = getProjectDir(channel);
  const ts = timestamp();
  const slug = topic.replace(/[^a-zA-Z0-9가-힣]/g, '_').slice(0, 30);

  console.log(`\n=== CAROUSEL: ${channel} ===`);
  console.log(`Topic: ${topic}\n`);

  // ─── Step 1: Generate content via Claude ───
  console.log('STEP 1/3: Generating carousel content...\n');
  const Anthropic = (await import('@anthropic-ai/sdk')).default;
  const client = new Anthropic({ apiKey: CONFIG.anthropic_api_key });

  const CAROUSEL_PROMPTS = {
    aiwatda: `너는 'AI왔다' 인스타그램 캐러셀 콘텐츠 작가야.
주어진 주제로 7장짜리 캐러셀 슬라이드 콘텐츠를 만들어.
타겟: 20-40세 한국인. AI를 업무와 일상에 활용하고 싶은 사람.
톤: 트렌디하고 핵심만 짚는. 반말. 영어 용어는 한글 발음으로 표기.
특수문자 금지. 이모지 금지. 괄호 금지. 따옴표 금지.`,
    nomads: `너는 '노마즈컴퍼니' 인스타그램 캐러셀 콘텐츠 작가야.
노마즈컴퍼니는 울산 기반 B2B 기업 영상 전문 제작사야.
주어진 주제로 7장짜리 캐러셀 슬라이드 콘텐츠를 만들어.
타겟: 울산 중소기업 대표, 마케팅 담당자, 자영업자.
톤: 전문적이면서 친근한 존댓말. 신뢰감. 구체적 수치 활용.
특수문자 금지. 이모지 금지. 괄호 금지. 따옴표 금지.`
  };
  const jsonFormat = `
JSON 형식으로만 출력해:
{
  "slides": [
    { "type": "cover", "hook": "짧고 강렬한 훅 15자 이내", "subtitle": "부제 20자 이내" },
    { "type": "content", "number": "01", "title": "슬라이드 제목 10자 이내", "body": "핵심 내용 2-3줄. 줄당 18자 이내.", "tip": "강조 키워드 8자 이내" },
    { "type": "content", "number": "02", "title": "...", "body": "...", "tip": "..." },
    { "type": "content", "number": "03", "title": "...", "body": "...", "tip": "..." },
    { "type": "content", "number": "04", "title": "...", "body": "...", "tip": "..." },
    { "type": "content", "number": "05", "title": "...", "body": "...", "tip": "..." },
    { "type": "cta", "message": "팔로우하고 꿀팁 받기" }
  ]
}`;
  const systemPrompt = (CAROUSEL_PROMPTS[channel] || CAROUSEL_PROMPTS.aiwatda) + jsonFormat;

  const resp = await client.messages.create({
    model: 'claude-opus-4-6',
    max_tokens: 2000,
    system: systemPrompt,
    messages: [{ role: 'user', content: `주제: ${topic}\n\n7장 캐러셀 슬라이드 콘텐츠를 JSON으로 작성해. JSON만 출력해.` }]
  });

  let jsonText = resp.content[0].text.trim();
  const fenceMatch = jsonText.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenceMatch) jsonText = fenceMatch[1].trim();

  let data;
  try {
    data = JSON.parse(jsonText);
  } catch (e) {
    console.error('Failed to parse carousel JSON from Claude:', e.message);
    console.error('Raw output:', jsonText);
    process.exit(1);
  }

  if (!data.slides || data.slides.length !== 7) {
    console.error(`Expected 7 slides, got ${data.slides?.length || 0}`);
    process.exit(1);
  }

  console.log('Content generated:');
  data.slides.forEach((s, i) => {
    if (s.type === 'cover') console.log(`  Slide ${i + 1} (cover): ${s.hook}`);
    else if (s.type === 'cta') console.log(`  Slide ${i + 1} (cta): ${s.message}`);
    else console.log(`  Slide ${i + 1} (${s.number}): ${s.title}`);
  });

  // ─── Step 2: Build HyperFrames composition ───
  console.log('\nSTEP 2/3: Building carousel composition...\n');

  const carouselDir = path.join(__dirname, 'carousel-project');
  ensureDir(carouselDir);

  // Create HyperFrames project files if missing
  const hfJson = path.join(carouselDir, 'hyperframes.json');
  if (!fs.existsSync(hfJson)) {
    fs.writeFileSync(hfJson, JSON.stringify({
      "$schema": "https://hyperframes.heygen.com/schema/hyperframes.json",
      "registry": "https://raw.githubusercontent.com/heygen-com/hyperframes/main/registry",
      "paths": { "blocks": "compositions", "components": "compositions/components", "assets": "assets" }
    }, null, 2));
  }
  const pkgJson = path.join(carouselDir, 'package.json');
  if (!fs.existsSync(pkgJson)) {
    fs.writeFileSync(pkgJson, JSON.stringify({
      "name": "aiwatda-carousel", "private": true, "type": "module",
      "scripts": {
        "dev": "npx --yes hyperframes@0.6.7 preview",
        "check": "npx --yes hyperframes@0.6.7 lint && npx --yes hyperframes@0.6.7 validate && npx --yes hyperframes@0.6.7 inspect",
        "render": "npx --yes hyperframes@0.6.7 render"
      }
    }, null, 2));
  }

  // Build slide HTML
  function escHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

  const cover = data.slides[0];
  const contents = data.slides.slice(1, 6);
  const cta = data.slides[6];

  // Channel-specific branding
  const BRAND = {
    aiwatda: { name: 'AI왔다', handle: '@aiwatda', accent: '#00f0ff', gradient: 'linear-gradient(135deg,#00f0ff,#764ba2)' },
    nomads: { name: 'NOMADS', handle: '@nomadscompany', accent: '#f0a500', gradient: 'linear-gradient(135deg,#f0a500,#e04e1a)' }
  };
  const brand = BRAND[channel] || BRAND.aiwatda;

  let slidesHtml = '';

  // Cover slide
  slidesHtml += `
      <div id="slide-cover" class="clip" data-start="0" data-duration="1" data-track-index="0"
           style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:80px;">
        <div style="font-size:20px;font-weight:700;color:${brand.accent};letter-spacing:6px;margin-bottom:40px;">${escHtml(brand.name)}</div>
        <div style="font-size:72px;font-weight:900;color:#fff;text-align:center;line-height:1.2;margin-bottom:30px;">${escHtml(cover.hook)}</div>
        <div style="font-size:32px;font-weight:400;color:#888;text-align:center;">${escHtml(cover.subtitle)}</div>
        <div style="position:absolute;bottom:60px;font-size:22px;color:#555;letter-spacing:4px;">${escHtml(brand.handle)}</div>
      </div>`;

  // Content slides
  contents.forEach((s, i) => {
    slidesHtml += `
      <div id="slide-${i + 1}" class="clip" data-start="${i + 1}" data-duration="1" data-track-index="${i + 1}"
           style="position:absolute;inset:0;display:flex;flex-direction:column;padding:80px;">
        <div style="display:flex;align-items:center;gap:16px;margin-bottom:40px;">
          <div style="width:56px;height:56px;border-radius:50%;background:${brand.gradient};display:flex;align-items:center;justify-content:center;font-size:24px;font-weight:900;color:#fff;">${escHtml(s.number)}</div>
          <div style="font-size:18px;font-weight:700;color:${brand.accent};letter-spacing:4px;">${escHtml(brand.name)}</div>
        </div>
        <div style="font-size:48px;font-weight:900;color:#fff;margin-bottom:30px;line-height:1.3;">${escHtml(s.title)}</div>
        <div style="font-size:30px;font-weight:400;color:#ccc;line-height:1.7;flex:1;white-space:pre-wrap;">${escHtml(s.body)}</div>
        <div style="margin-top:30px;padding:20px 32px;border:2px solid #00f0ff;border-radius:12px;display:inline-block;align-self:flex-start;">
          <span style="font-size:28px;font-weight:700;color:${brand.accent};">${escHtml(s.tip)}</span>
        </div>
      </div>`;
  });

  // CTA slide
  slidesHtml += `
      <div id="slide-cta" class="clip" data-start="6" data-duration="1" data-track-index="6"
           style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:80px;">
        <div style="font-size:56px;font-weight:900;color:#fff;text-align:center;margin-bottom:40px;line-height:1.3;">${escHtml(cta.message)}</div>
        <div style="padding:20px 60px;background:${brand.gradient};border-radius:50px;margin-bottom:40px;">
          <span style="font-size:32px;font-weight:700;color:#fff;">팔로우</span>
        </div>
        <div style="font-size:28px;font-weight:700;color:${brand.accent};">${escHtml(brand.handle)}</div>
      </div>`;

  const compositionHtml = `<!doctype html>
<html lang="ko">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=1080, height=1080" />
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;700;900&display=swap" />
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script>
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { margin: 0; width: 1080px; height: 1080px; overflow: hidden; background: #0a0a0a; font-family: 'Noto Sans KR', 'Malgun Gothic', sans-serif; }
      #root { position: relative; width: 1080px; height: 1080px; background: linear-gradient(160deg, #0f0f1a 0%, #0a0a0a 40%, #0d0d18 100%); }
      #root::before { content: ''; position: absolute; inset: 0; background-image:
        linear-gradient(rgba(0,240,255,0.03) 1px, transparent 1px),
        linear-gradient(90deg, rgba(0,240,255,0.03) 1px, transparent 1px);
        background-size: 60px 60px; pointer-events: none; }
      .clip { opacity: 0; }
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="7" data-width="1080" data-height="1080">
${slidesHtml}
    </div>
    <script>
      window.__timelines = window.__timelines || {};
      const tl = gsap.timeline({ paused: true });
      tl.set("#slide-cover", { opacity: 1 }, 0);
      tl.set("#slide-cover", { opacity: 0 }, 1);
      tl.set("#slide-1", { opacity: 1 }, 1);
      tl.set("#slide-1", { opacity: 0 }, 2);
      tl.set("#slide-2", { opacity: 1 }, 2);
      tl.set("#slide-2", { opacity: 0 }, 3);
      tl.set("#slide-3", { opacity: 1 }, 3);
      tl.set("#slide-3", { opacity: 0 }, 4);
      tl.set("#slide-4", { opacity: 1 }, 4);
      tl.set("#slide-4", { opacity: 0 }, 5);
      tl.set("#slide-5", { opacity: 1 }, 5);
      tl.set("#slide-5", { opacity: 0 }, 6);
      tl.set("#slide-cta", { opacity: 1 }, 6);
      window.__timelines["main"] = tl;
    </script>
  </body>
</html>`;

  fs.writeFileSync(path.join(carouselDir, 'index.html'), compositionHtml);
  console.log('Composition written to carousel-project/index.html');

  // Lint check
  try {
    execSync(`npx --yes hyperframes@0.6.7 lint`, { cwd: carouselDir, stdio: 'pipe' });
    console.log('Lint: passed');
  } catch (e) {
    console.warn('Lint warnings:', e.stdout?.toString() || e.stderr?.toString());
  }

  // ─── Step 3: Render snapshots ───
  console.log('\nSTEP 3/3: Rendering carousel slides...\n');

  const snapshotsDir = path.join(carouselDir, 'snapshots');
  if (fs.existsSync(snapshotsDir)) fs.rmSync(snapshotsDir, { recursive: true });

  execSync(`npx --yes hyperframes@0.6.7 snapshot --at 0.5,1.5,2.5,3.5,4.5,5.5,6.5`, {
    cwd: carouselDir,
    stdio: 'inherit',
    timeout: 120000
  });

  // Copy PNGs to output directory
  const pngFiles = fs.readdirSync(snapshotsDir)
    .filter(f => f.endsWith('.png'))
    .sort();

  if (pngFiles.length === 0) {
    console.error('No PNG files generated. Check HyperFrames output.');
    process.exit(1);
  }

  const carouselOutDir = path.join(outDir, `${ts}_${slug}_carousel`);
  ensureDir(carouselOutDir);

  pngFiles.forEach((f, i) => {
    const src = path.join(snapshotsDir, f);
    const dest = path.join(carouselOutDir, `slide_${String(i + 1).padStart(2, '0')}.png`);
    fs.copyFileSync(src, dest);
  });

  console.log(`\n=== DONE ===`);
  console.log(`${pngFiles.length} carousel slides saved to:`);
  console.log(`  ${carouselOutDir}`);
  pngFiles.forEach((_, i) => {
    console.log(`  slide_${String(i + 1).padStart(2, '0')}.png`);
  });

  return carouselOutDir;
}

// ─── 7. ALL: Run full pipeline ───
async function cmdAll(channel, topic, videoPath, opts = {}) {
  console.log(`\n=== WATDA PIPELINE: ${channel}${opts.short ? ' (SHORT MODE)' : ''} ===\n`);
  const ch = CONFIG.channels[channel];
  // Enable flux for any channel that has image_provider/style_preset set, OR aiwatda by default
  const fluxEnabled = !videoPath && (ch?.image_provider || ch?.style_preset || channel === 'aiwatda' || channel === 'nomads');
  const totalSteps = fluxEnabled ? 5 : 4;

  console.log(`STEP 1/${totalSteps}: Generating script${opts.short ? ' (short mode)' : ''}...\n`);
  const scriptPath = await cmdScript(channel, topic, opts.short ? 'short' : 'long');

  console.log(`\nSTEP 2/${totalSteps}: Generating voice...\n`);
  const voicePath = await cmdVoice(channel, scriptPath);

  console.log(`\nSTEP 3/${totalSteps}: Generating subtitles...\n`);
  await cmdSubtitle(channel, voicePath);

  let video = videoPath;
  if (!video && fluxEnabled) {
    console.log(`\nSTEP 4/${totalSteps}: Generating Flux visuals...\n`);
    video = await cmdFlux(channel, voicePath);
  } else if (!video) {
    video = getLatestSource(channel);
  }

  if (video) {
    console.log(`\nSTEP ${totalSteps}/${totalSteps}: Rendering final video...\n`);
    await cmdRender(channel, video, voicePath);
  } else {
    console.log(`\nSTEP ${totalSteps}/${totalSteps}: Skipped (no video in source folder)`);
    console.log(`Put a video in: ${path.resolve(__dirname, CONFIG.channels[channel].source_dir)}`);
    console.log(`Then run: watda render ${channel} your_video.mp4 "${voicePath}"`);
  }

  console.log('\n=== PIPELINE COMPLETE ===\n');
}

// ─── CLI Router ───
const args = process.argv.slice(2);
const command = args[0];

const HELP = `
watda - Content automation for watda channels

Commands:
  watda script   <channel> <topic>                Generate narration script
  watda voice    <channel> <script.txt>           Generate TTS audio
  watda subtitle <channel> <voice.mp3>            Generate SRT subtitles
  watda flux     <channel> <voice.mp3>            Generate Flux visuals (for channels without source footage)
  watda render   <channel> <video.mp4> <voice.mp3> Combine video+audio+subs
  watda carousel <channel> <topic>                Generate Instagram carousel slides
  watda all      <channel> <topic> [video.mp4]    Run full pipeline (auto-flux for aiwatda)

  watda voices                                    List available voices
  watda channels                                  List configured channels

Channels: ulsanwatda, englishwatda, aiwatda, nomads

Examples:
  watda script ulsanwatda "울산 태화강 국가정원"
  watda all aiwatda "GPT-5 출시 소식" ./footage.mp4
`;

async function main() {
  if (!command || command === 'help' || command === '--help') {
    console.log(HELP);
    process.exit(0);
  }

  if (command === 'voices') {
    console.log('Fetching available voices...\n');
    const res = await fetch('https://api.elevenlabs.io/v1/voices', {
      headers: { 'xi-api-key': CONFIG.elevenlabs_api_key }
    });
    const data = await res.json();
    console.log('ID                          | Name                          | Accent     | Gender');
    console.log('-'.repeat(95));
    data.voices.forEach(v => {
      const id = v.voice_id.padEnd(27);
      const name = (v.name || '').padEnd(30);
      const accent = (v.labels?.accent || '').padEnd(10);
      const gender = v.labels?.gender || '';
      console.log(`${id} | ${name} | ${accent} | ${gender}`);
    });
    process.exit(0);
  }

  if (command === 'channels') {
    console.log('\nConfigured channels:\n');
    for (const [name, ch] of Object.entries(CONFIG.channels)) {
      console.log(`  ${name}`);
      console.log(`    Voice: ${ch.voice_name}`);
      console.log(`    Description: ${ch.description}`);
      console.log(`    Output: ${ch.output_dir}\n`);
    }
    process.exit(0);
  }

  const channel = args[1];
  if (!channel || !CONFIG.channels[channel]) {
    console.error(`Please specify a valid channel: ${Object.keys(CONFIG.channels).join(', ')}`);
    process.exit(1);
  }

  // Common flags
  const short = args.includes('--short');
  const positional = args.filter((a) => !a.startsWith('--'));

  switch (command) {
    case 'script': {
      const topic = positional.slice(2).join(' ');
      if (!topic) { console.error('Usage: watda script <channel> <topic> [--short]'); process.exit(1); }
      await cmdScript(channel, topic, short ? 'short' : 'long');
      break;
    }
    case 'voice':
      if (!args[2]) { console.error('Usage: watda voice <channel> <script.txt>'); process.exit(1); }
      await cmdVoice(channel, args[2]);
      break;
    case 'subtitle':
      if (!args[2]) { console.error('Usage: watda subtitle <channel> <voice.mp3>'); process.exit(1); }
      await cmdSubtitle(channel, args[2]);
      break;
    case 'flux': {
      if (!args[2]) { console.error('Usage: watda flux <channel> <voice.mp3> [--pollinations|--fal|--together|--imagen]'); process.exit(1); }
      const providerOverride = args.includes('--pollinations') ? 'pollinations'
        : args.includes('--fal') ? 'fal'
        : args.includes('--together') ? 'together'
        : args.includes('--imagen') ? 'imagen'
        : undefined;
      await cmdFlux(channel, args[2], providerOverride);
      break;
    }
    case 'img': {
      // watda img <channel> "<prompt>" [--together|--fal|--pollinations|--imagen]
      const pos = positional.slice(2);
      if (!pos.length) { console.error('Usage: watda img <channel> "<prompt>" [--together|--fal|--pollinations|--imagen]'); process.exit(1); }
      const prompt = pos.join(' ');
      const providerOverride = args.includes('--pollinations') ? 'pollinations'
        : args.includes('--fal') ? 'fal'
        : args.includes('--together') ? 'together'
        : args.includes('--imagen') ? 'imagen'
        : undefined;
      await cmdImg(channel, prompt, providerOverride);
      break;
    }
    case 'regen': {
      // watda regen <channel> <voice.mp3> <index> "<new prompt>" [--together|...]
      const pos = positional.slice(2);
      if (pos.length < 3) { console.error('Usage: watda regen <channel> <voice.mp3> <index> "<new prompt>" [--together|--fal|--pollinations|--imagen]'); process.exit(1); }
      const [voicePath, indexStr, ...promptWords] = pos;
      const newPrompt = promptWords.join(' ');
      const providerOverride = args.includes('--pollinations') ? 'pollinations'
        : args.includes('--fal') ? 'fal'
        : args.includes('--together') ? 'together'
        : args.includes('--imagen') ? 'imagen'
        : undefined;
      await cmdRegen(channel, voicePath, Number(indexStr), newPrompt, providerOverride);
      break;
    }
    case 'render':
      if (!args[2] || !args[3]) { console.error('Usage: watda render <channel> <video.mp4> <voice.mp3>'); process.exit(1); }
      await cmdRender(channel, args[2], args[3]);
      break;
    case 'all': {
      const posAfterCh = positional.slice(2);
      if (!posAfterCh.length) { console.error('Usage: watda all <channel> <topic> [video.mp4] [--short]'); process.exit(1); }
      const lastPos = posAfterCh[posAfterCh.length - 1];
      const explicitVideo = lastPos?.endsWith('.mp4') ? lastPos : undefined;
      const topic = (explicitVideo ? posAfterCh.slice(0, -1) : posAfterCh).join(' ');
      await cmdAll(channel, topic, explicitVideo, { short });
      break;
    }
    case 'carousel': {
      const topic = positional.slice(2).join(' ');
      if (!topic) { console.error('Usage: watda carousel <channel> <topic>'); process.exit(1); }
      await cmdCarousel(channel, topic);
      break;
    }
    default:
      console.error(`Unknown command: ${command}`);
      console.log(HELP);
      process.exit(1);
  }
}

main().catch(err => {
  console.error('Error:', err.message);
  process.exit(1);
});
