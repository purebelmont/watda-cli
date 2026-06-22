import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

const FFMPEG = 'C:/Users/james/AppData/Local/Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-8.1.1-full_build/bin/ffmpeg.exe';
const FFPROBE = 'C:/Users/james/AppData/Local/Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-8.1.1-full_build/bin/ffprobe.exe';
const PYTHON = 'C:/Users/james/AppData/Local/Programs/Python/Python312/python.exe';
const BLUR_SCRIPT = 'C:/Users/james/Claude/2.watda-cli/blur-faces.py';
const SOURCE_DIR = 'C:/Users/james/Claude/2.ulsanwatda/source';
const CLIP_DURATION = 6; // seconds per clip
const DISPLAY_TIME_DEFAULT = 1.1; // seconds per subtitle segment

// Get all source videos
function getSourceVideos() {
  return fs.readdirSync(SOURCE_DIR)
    .filter(f => /\.(mp4|mov)$/i.test(f))
    .map(f => path.join(SOURCE_DIR, f));
}

// Get video duration
function getDuration(file) {
  try {
    return parseFloat(execSync(`"${FFPROBE}" -v quiet -show_entries format=duration -of csv=p=0 "${file}"`, { encoding: 'utf8' }).trim());
  } catch { return 0; }
}

// Pick random clips, avoiding repeats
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

// Generate dynamic ASS from script text with **keywords**
function cleanText(text) {
  return text.replace(/["""'''\u2018\u2019\u201C\u201D…·\-\-—]/g, '').replace(/\*\*/g, '').trim();
}

function generateASS(scriptText, title) {
  const lines = scriptText.split(/\n+/).filter(l => l.trim().length > 0);

  // Parse lines, extract keywords
  const segments = [];
  for (const line of lines) {
    const hasKeyword = line.includes('**');
    // Split line into parts if too long
    if (line.length <= 18) {
      segments.push({ text: cleanText(line), isKeyword: hasKeyword, raw: line });
    } else {
      // Split by punctuation or at ~15 chars
      const parts = line.split(/(?<=[.!?,])\s*/).filter(p => p.trim());
      for (const part of parts) {
        if (part.length <= 18) {
          segments.push({ text: cleanText(part), isKeyword: part.includes('**'), raw: part });
        } else {
          // Split further
          let rem = part.trim();
          while (rem.length > 18) {
            let splitIdx = rem.lastIndexOf(' ', 18);
            if (splitIdx === -1) splitIdx = 18;
            const chunk = rem.slice(0, splitIdx).trim();
            segments.push({ text: cleanText(chunk), isKeyword: chunk.includes('**'), raw: chunk });
            rem = rem.slice(splitIdx).trim();
          }
          if (rem) segments.push({ text: cleanText(rem), isKeyword: rem.includes('**'), raw: rem });
        }
      }
    }
  }

  const DISPLAY_TIME = DISPLAY_TIME_DEFAULT;
  const TITLE_DURATION = 6;
  const colors = ['&H00BBFF&', '&HFF69B4&', '&H5F7FFF&', '&HFFAA44&', '&H00FFAA&', '&H00DDFF&'];
  let colorIdx = 0;

  let ass = `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: M1,Malgun Gothic,72,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,1,0,0,0,100,100,3,0,1,5,2,2,80,80,500,1
Style: C4,Cafe24 Ssurround,72,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,1,0,0,0,100,100,3,0,1,5,2,2,80,80,500,1
Style: C4big,Cafe24 Ssurround,92,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,1,0,0,0,100,100,3,0,1,6,2,2,80,80,500,1
Style: B7,HANBatang,72,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,1,0,0,0,100,100,3,0,1,5,2,2,80,80,500,1
Style: B7big,HANBatang,92,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,1,0,0,0,100,100,3,0,1,6,2,2,80,80,500,1
Style: Title,Cafe24 Ssurround,160,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,1,0,0,0,100,100,5,0,1,8,3,5,60,60,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  // Subtitle segments (no title)
  let time = 0.2;
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const start = time;
    const end = time + DISPLAY_TIME;
    const startStr = formatTime(start);
    const endStr = formatTime(end);

    if (seg.isKeyword) {
      const color = colors[colorIdx % colors.length];
      colorIdx++;
      ass += `Dialogue: 0,${startStr},${endStr},C4big,,0,0,0,,{\\fad(60,60)\\c${color}\\fscx130\\fscy130\\t(0,130,\\fscx100\\fscy100)\\t(250,500,\\c&HFFFFFF&)\\t(500,650,\\c${color})}${seg.text}\n`;
    } else if (i % 5 === 3) {
      // Every 5th line use HANBatang for variety
      ass += `Dialogue: 0,${startStr},${endStr},B7,,0,0,0,,{\\fad(60,60)\\c&HBBBBBB&\\fs58}${seg.text}\n`;
    } else {
      ass += `Dialogue: 0,${startStr},${endStr},M1,,0,0,0,,{\\fad(60,60)\\fscx85\\fscy85\\t(0,100,\\fscx100\\fscy100)}${seg.text}\n`;
    }

    time = end + 0.1;
  }

  return { ass, totalDuration: time + 1 };
}

function formatTime(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const cs = Math.round((seconds % 1) * 100);
  return `${h}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}.${String(cs).padStart(2,'0')}`;
}

// Main render function
function renderVideo(scriptPath, outputPath) {
  const scriptText = fs.readFileSync(scriptPath, 'utf8').trim();
  const title = path.basename(scriptPath).replace(/^\d+_/, '').replace(/_script\.txt$/, '').replace(/_/g, ' ');

  console.log(`\n=== Rendering: ${title} ===\n`);

  // 1. Generate ASS
  console.log('1. Generating dynamic subtitles...');
  const { ass, totalDuration } = generateASS(scriptText, title);
  const assPath = scriptPath.replace('_script.txt', '_auto.ass');
  fs.writeFileSync(assPath, ass);
  console.log(`   Duration: ${totalDuration.toFixed(1)}s, saved: ${path.basename(assPath)}`);

  // 2. Pick and combine clips
  console.log('2. Picking random clips...');
  const videos = getSourceVideos();
  const clips = pickClips(videos, totalDuration);
  console.log(`   Using ${clips.length} clips:`);
  clips.forEach((c, i) => console.log(`   ${i+1}. ${path.basename(c.file)} (${c.start.toFixed(1)}s-${(c.start+c.duration).toFixed(1)}s)`));

  // 3. Create concat file
  const tmpDir = path.dirname(outputPath);
  const clipPaths = [];

  clips.forEach((clip, i) => {
    const clipOut = path.join(tmpDir, `_clip_${i}.mp4`);
    execSync(`"${FFMPEG}" -y -ss ${clip.start.toFixed(2)} -t ${clip.duration.toFixed(2)} -i "${clip.file}" -vf "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920" -c:v libx264 -preset ultrafast -an -r 30 "${clipOut}"`, { stdio: ['ignore','ignore','ignore'], timeout: 60000 });
    clipPaths.push(clipOut);
  });

  // 4. Concat clips
  console.log('3. Concatenating clips...');
  const concatFile = path.join(tmpDir, '_concat.txt');
  fs.writeFileSync(concatFile, clipPaths.map(p => `file '${p.replace(/\\/g, '/')}'`).join('\n'));
  const concatOut = path.join(tmpDir, '_concat.mp4');
  execSync(`"${FFMPEG}" -y -f concat -safe 0 -i "${concatFile}" -c copy "${concatOut}"`, { stdio: ['ignore','ignore','ignore'], timeout: 60000 });

  // 5. Overlay subtitles
  console.log('4. Burning subtitles...');
  const assEscaped = assPath.replace(/\\/g, '/').replace(/:/g, '\\:');
  execSync(`"${FFMPEG}" -y -i "${concatOut}" -vf "ass='${assEscaped}'" -c:v libx264 -preset fast -crf 23 -an "${outputPath}"`, { stdio: ['ignore','ignore','ignore'], timeout: 120000 });

  // Cleanup temp files
  clipPaths.forEach(p => fs.unlinkSync(p));
  fs.unlinkSync(concatFile);
  fs.unlinkSync(concatOut);

  const size = (fs.statSync(outputPath).size / 1024 / 1024).toFixed(1);
  console.log(`\nDone! ${outputPath} (${size}MB)\n`);
}

// Run for specified scripts
const scripts = process.argv.slice(2);
if (scripts.length === 0) {
  console.log('Usage: node render-multi.js <script1.txt> [script2.txt] ...');
  process.exit(1);
}

for (const s of scripts) {
  const outPath = s.replace('_script.txt', '_final.mp4');
  renderVideo(s, outPath);
}
