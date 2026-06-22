import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

const FFMPEG = 'C:/Users/james/AppData/Local/Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-8.1.1-full_build/bin/ffmpeg.exe';
const FFPROBE = 'C:/Users/james/AppData/Local/Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-8.1.1-full_build/bin/ffprobe.exe';
const CLIP_DURATION = 6;

// ─── Helpers ───
function getSourceVideos(sourceDir) {
  return fs.readdirSync(sourceDir)
    .filter(f => /\.(mp4|mov)$/i.test(f))
    .map(f => path.join(sourceDir, f));
}

function getDuration(file) {
  try {
    return parseFloat(execSync(`"${FFPROBE}" -v quiet -show_entries format=duration -of csv=p=0 "${file}"`, { encoding: 'utf8' }).trim());
  } catch { return 0; }
}

function pickClips(videos, totalDuration) {
  const clips = [];
  const shuffled = [...videos].sort(() => Math.random() - 0.5);
  let remaining = totalDuration;
  let idx = 0;
  while (remaining > 0) {
    const video = shuffled[idx % shuffled.length];
    const vidDur = getDuration(video);
    if (vidDur < 3) { idx++; continue; }
    const clipLen = Math.min(CLIP_DURATION, remaining);
    const maxStart = Math.max(0, vidDur - clipLen - 1);
    const startTime = Math.random() * maxStart;
    clips.push({ file: video, start: startTime, duration: clipLen });
    remaining -= clipLen;
    idx++;
  }
  return clips;
}

function cleanText(text) {
  return text.replace(/["""'''\u2018\u2019\u201C\u201D…·\-\-—]/g, '').replace(/\*\*/g, '').trim();
}

function formatTime(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const cs = Math.round((seconds % 1) * 100);
  return `${h}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}.${String(cs).padStart(2,'0')}`;
}

function isEnglishLine(text) {
  const ascii = text.replace(/[^a-zA-Z]/g, '').length;
  return ascii > text.replace(/\s/g, '').length * 0.4;
}

// ─── ASS Generation using ElevenLabs character timestamps ───
function generateSyncedASS(timestamps, scriptText) {
  let ass = `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: M1,Malgun Gothic,72,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,1,0,0,0,100,100,0,0,1,5,2,2,80,80,500,1
Style: ENG,Malgun Gothic,92,&H00B5BA0A,&H000000FF,&H00000000,&H00000000,1,0,0,0,100,100,0,0,1,6,2,2,80,80,500,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  const chars = timestamps.characters;
  const starts = timestamps.character_start_times_seconds;
  const ends = timestamps.character_end_times_seconds;

  // Rebuild the TTS text from characters and find line boundaries
  const ttsText = chars.join('');
  const scriptLines = scriptText.split(/\n+/).filter(l => l.trim().length > 0);
  const cleanLines = scriptLines.map(l => cleanText(l)).filter(l => l.length > 0);

  // Walk through TTS text matching each script line
  let charIdx = 0;
  const timings = [];

  for (const lineText of cleanLines) {
    // Find where this line starts in the TTS character array
    // Skip newlines and whitespace to find first matching char
    while (charIdx < chars.length && (chars[charIdx] === '\n' || chars[charIdx] === '\r')) {
      charIdx++;
    }

    const lineStart = charIdx;
    // Advance charIdx by the length of this line in the TTS text
    let matched = 0;
    const lineClean = lineText.replace(/\s/g, '');
    while (charIdx < chars.length && matched < lineClean.length) {
      if (chars[charIdx] !== '\n' && chars[charIdx] !== '\r' && chars[charIdx] !== ' ') {
        matched++;
      }
      charIdx++;
    }
    const lineEnd = charIdx - 1;

    // Get timing from first and last non-whitespace character
    let startTime = starts[lineStart] || 0;
    let endTime = ends[lineEnd] || startTime + 1;

    // Find actual first non-whitespace start
    for (let j = lineStart; j <= lineEnd; j++) {
      if (chars[j] !== '\n' && chars[j] !== ' ') {
        startTime = starts[j];
        break;
      }
    }

    timings.push({ text: lineText, startTime, endTime });
  }

  // Prevent overlap
  for (let t = 0; t < timings.length - 1; t++) {
    if (timings[t].endTime > timings[t + 1].startTime - 0.05) {
      timings[t].endTime = timings[t + 1].startTime - 0.05;
    }
  }

  // Generate dialogues
  for (const { text, startTime, endTime } of timings) {
    if (endTime <= startTime) continue;

    const startStr = formatTime(startTime);
    const endStr = formatTime(endTime);
    const isEng = isEnglishLine(text);

    if (isEng) {
      ass += `Dialogue: 0,${startStr},${endStr},ENG,,0,0,0,,{\\fad(80,80)}${text}\n`;
    } else {
      ass += `Dialogue: 0,${startStr},${endStr},M1,,0,0,0,,{\\fad(80,80)}${text}\n`;
    }
  }

  return ass;
}

// ─── Main ───
const scriptPath = process.argv[2];
const channel = process.argv[3] || 'ulsanwatda';
if (!scriptPath) { console.log('Usage: node render-synced.js <script.txt> [channel]'); process.exit(1); }

// Resolve source dir from channel
const channelSourceMap = {
  ulsanwatda: 'C:/Users/james/Claude/2.ulsanwatda/source',
  englishwatda: 'C:/Users/james/Claude/2.englishwatda/source',
  aiwatda: 'C:/Users/james/Claude/2.aiwatda/source',
};
const sourceDir = channelSourceMap[channel] || channelSourceMap.ulsanwatda;

const voicePath = scriptPath.replace('_script.txt', '_voice.mp3');
const timestampsPath = scriptPath.replace('_script.txt', '_timestamps.json');
const assPath = scriptPath.replace('_script.txt', '_synced.ass');
const outputPath = scriptPath.replace('_script.txt', '_final.mp4');
const scriptText = fs.readFileSync(scriptPath, 'utf8');

console.log('\n=== SYNCED RENDER ===\n');

// 1. Voice
if (!fs.existsSync(voicePath)) {
  console.error(`Voice not found: ${voicePath}\nRun: watda voice ${channel} "${scriptPath}"`);
  process.exit(1);
}
if (!fs.existsSync(timestampsPath)) {
  console.error(`Timestamps not found: ${timestampsPath}\nRe-run: watda voice ${channel} "${scriptPath}"`);
  process.exit(1);
}
const audioDuration = getDuration(voicePath);
console.log(`1. Voice: ${path.basename(voicePath)} (${audioDuration.toFixed(1)}s)`);

// 2. Load ElevenLabs timestamps
console.log('2. Loading ElevenLabs character timestamps...');
const timestamps = JSON.parse(fs.readFileSync(timestampsPath, 'utf8'));
console.log(`   ${timestamps.characters.length} characters with precise timing`);

// 3. Generate synced ASS
console.log('3. Generating synced subtitles...');
const ass = generateSyncedASS(timestamps, scriptText);
fs.writeFileSync(assPath, ass);

// 4. Pick and combine clips
console.log('4. Picking random clips...');
const videos = getSourceVideos(sourceDir);
const clips = pickClips(videos, audioDuration);
console.log(`   ${clips.length} clips selected`);

const tmpDir = path.dirname(outputPath);
const clipPaths = [];
clips.forEach((clip, i) => {
  const clipOut = path.join(tmpDir, `_clip_${i}.mp4`);
  execSync(`"${FFMPEG}" -y -ss ${clip.start.toFixed(2)} -t ${clip.duration.toFixed(2)} -i "${clip.file}" -vf "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920" -c:v libx264 -preset ultrafast -an -r 30 "${clipOut}"`, { stdio: ['ignore','ignore','ignore'], timeout: 60000 });
  clipPaths.push(clipOut);
});

// 5. Concat
console.log('5. Concatenating clips...');
const concatFile = path.join(tmpDir, '_concat.txt');
fs.writeFileSync(concatFile, clipPaths.map(p => `file '${p.replace(/\\/g, '/')}'`).join('\n'));
const concatOut = path.join(tmpDir, '_concat.mp4');
execSync(`"${FFMPEG}" -y -f concat -safe 0 -i "${concatFile}" -c copy "${concatOut}"`, { stdio: ['ignore','ignore','ignore'], timeout: 60000 });

// 6. Final render (video + voice + subtitles)
console.log('6. Final render...');
const assEscaped = assPath.replace(/\\/g, '/').replace(/:/g, '\\:');
execSync(`"${FFMPEG}" -y -i "${concatOut}" -i "${voicePath}" -vf "ass='${assEscaped}'" -c:v libx264 -preset fast -crf 23 -c:a aac -b:a 256k -ar 48000 -shortest "${outputPath}"`, { stdio: ['ignore','ignore','ignore'], timeout: 180000 });

// Cleanup
clipPaths.forEach(p => fs.unlinkSync(p));
fs.unlinkSync(concatFile);
fs.unlinkSync(concatOut);
fs.unlinkSync(assPath);

const size = (fs.statSync(outputPath).size / 1024 / 1024).toFixed(1);
console.log(`\nDone! ${outputPath} (${size}MB)`);
