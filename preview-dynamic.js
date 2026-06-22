import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const FFMPEG = '"C:/Users/james/AppData/Local/Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-8.1.1-full_build/bin/ffmpeg.exe"';
const outDir = 'C:/Users/james/Claude/2.watda-cli/previews';

// ASS subtitle with dynamic styling
// Key: use inline override tags for per-word styling
// {\c&HBBGGRR&} = color, {\b1} = bold, {\fs20} = font size, {\fad(200,0)} = fade in

const assHeader = `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Main,Malgun Gothic,42,&H00FFFFFF,&H000000FF,&H00000000,&H80000000,1,0,0,0,100,100,2,0,1,3,0,2,40,40,120,1
Style: Accent,Malgun Gothic,48,&H0000DDFF,&H000000FF,&H00000000,&H80000000,1,0,0,0,100,100,2,0,1,3,0,2,40,40,120,1
Style: Pop,Malgun Gothic,56,&H005FFFEF,&H000000FF,&H00222222,&H80000000,1,0,0,0,100,100,2,0,1,4,0,2,40,40,120,1
Style: Soft,Malgun Gothic,38,&H00AAAAAA,&H000000FF,&H00000000,&H80000000,0,0,0,0,100,100,1,0,1,2,0,2,40,40,120,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

// Style 1: Dynamic keyword highlighting with color mixing
const style1Lines = [
  `Dialogue: 0,0:00:00.00,0:00:02.50,Main,,0,0,0,,{\\fad(300,0)}좋아하는 사람 앞에서`,
  `Dialogue: 0,0:00:02.50,0:00:05.00,Pop,,0,0,0,,{\\fad(200,0)}갑자기 {\\c&H00BBFF&\\fs52}말문이 막힌{\\r} 적 있지?`,
  `Dialogue: 0,0:00:05.50,0:00:07.50,Soft,,0,0,0,,{\\fad(200,0)}평소엔 말 잘하는데.`,
  `Dialogue: 0,0:00:07.50,0:00:10.00,Main,,0,0,0,,{\\fad(200,0)}그 사람 앞에서만{\\c&HFF69B4&} 왜 이렇게{\\r}`,
  `Dialogue: 0,0:00:10.00,0:00:12.50,Accent,,0,0,0,,{\\fad(200,0)\\fs52}조용해지냐고.`,
  `Dialogue: 0,0:00:13.00,0:00:15.00,Main,,0,0,0,,{\\fad(200,0)}이거 {\\c&H5F7FFF&\\b1}소심한 게 아니야.{\\r}`,
  `Dialogue: 0,0:00:15.00,0:00:17.00,Pop,,0,0,0,,{\\fad(200,0)}오히려 {\\fs60\\c&H00FFFF&}반대야.{\\r}`,
  `Dialogue: 0,0:00:17.50,0:00:20.00,Main,,0,0,0,,{\\fad(200,0)}좋아하는 감정이 {\\c&HFF00FF&}클수록{\\r}`,
  `Dialogue: 0,0:00:20.00,0:00:22.50,Accent,,0,0,0,,{\\fad(200,0)}뇌가 {\\fs56\\c&H00DDFF&}과부하{\\r} 걸려.`,
];

const ass1 = assHeader + style1Lines.join('\n') + '\n';
const assPath1 = path.join(outDir, 'dynamic1.ass');
fs.writeFileSync(assPath1, ass1);

// Style 2: Word-by-word pop with alternating colors
const style2Lines = [
  `Dialogue: 0,0:00:00.00,0:00:02.50,Main,,0,0,0,,{\\fad(300,0)}좋아하는 사람 앞에서`,
  `Dialogue: 0,0:00:02.50,0:00:05.00,Main,,0,0,0,,{\\fad(200,0)}갑자기 {\\c&H00CCFF&\\fs50\\b1}말문이 막힌{\\r\\b0} 적 있지?`,
  `Dialogue: 0,0:00:05.50,0:00:07.50,Soft,,0,0,0,,{\\fad(200,0)}평소엔 말 잘하는데.`,
  `Dialogue: 0,0:00:07.50,0:00:10.00,Main,,0,0,0,,{\\fad(200,0)}그 사람 앞에서만\\N{\\c&HFF88CC&\\fs46}왜 이렇게 조용해지냐고.{\\r}`,
  `Dialogue: 0,0:00:10.50,0:00:12.50,Main,,0,0,0,,{\\fad(200,0)}이거 소심한 게 {\\c&H6666FF&\\fs50\\b1}아니야.{\\r}`,
  `Dialogue: 0,0:00:13.00,0:00:15.50,Pop,,0,0,0,,{\\fad(200,0)\\an5}오히려\\N{\\fs64\\c&H00FFAA&}반대야.{\\r}`,
  `Dialogue: 0,0:00:16.00,0:00:18.50,Main,,0,0,0,,{\\fad(200,0)}{\\c&HFFAA00&}좋아하는 감정{\\r}이 클수록`,
  `Dialogue: 0,0:00:18.50,0:00:21.00,Accent,,0,0,0,,{\\fad(200,0)}뇌가 {\\c&H00DDFF&\\fs54\\b1}과부하{\\r\\b0} 걸려.`,
  `Dialogue: 0,0:00:21.50,0:00:24.00,Main,,0,0,0,,{\\fad(200,0)}{\\c&HFFFFFF&\\fs44}'잘 보이고 싶다'는 욕구가\\N{\\c&HFF6699&\\fs48}너무 강해지는{\\r} 거거든.`,
];

const ass2 = assHeader + style2Lines.join('\n') + '\n';
const assPath2 = path.join(outDir, 'dynamic2.ass');
fs.writeFileSync(assPath2, ass2);

// Style 3: Center-screen kinetic text (Instagram Reels style)
const style3Header = `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Center,Malgun Gothic,52,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,1,0,0,0,100,100,3,0,1,4,0,5,40,40,0,1
Style: CenterAccent,Malgun Gothic,60,&H0000DDFF,&H000000FF,&H00000000,&H00000000,1,0,0,0,100,100,3,0,1,4,0,5,40,40,0,1
Style: CenterPop,Malgun Gothic,68,&H005FFFEF,&H000000FF,&H00333333,&H00000000,1,0,0,0,100,100,3,0,1,5,0,5,40,40,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

const style3Lines = [
  `Dialogue: 0,0:00:00.00,0:00:02.50,Center,,0,0,0,,{\\fad(250,150)}좋아하는 사람 앞에서`,
  `Dialogue: 0,0:00:02.50,0:00:05.00,CenterPop,,0,0,0,,{\\fad(250,150)}말문이 {\\c&H00BBFF&\\fs76}막힌{\\r} 적 있지?`,
  `Dialogue: 0,0:00:05.50,0:00:07.50,Center,,0,0,0,,{\\fad(250,150)\\fs44\\c&HBBBBBB&}평소엔 말 잘하는데.`,
  `Dialogue: 0,0:00:07.50,0:00:10.00,Center,,0,0,0,,{\\fad(250,150)}그 사람 앞에서만\\N{\\c&HFF69B4&\\fs58}왜 이렇게 조용해지냐고{\\r}`,
  `Dialogue: 0,0:00:10.50,0:00:12.50,CenterAccent,,0,0,0,,{\\fad(250,150)}소심한 게 {\\c&H6666FF&\\fs66}아니야{\\r}`,
  `Dialogue: 0,0:00:13.00,0:00:15.50,CenterPop,,0,0,0,,{\\fad(250,150)\\fs80}오히려 반대야`,
  `Dialogue: 0,0:00:16.00,0:00:18.50,Center,,0,0,0,,{\\fad(250,150)}{\\c&HFFAA44&}좋아하는 감정{\\r}이 클수록`,
  `Dialogue: 0,0:00:18.50,0:00:21.00,CenterPop,,0,0,0,,{\\fad(250,150)}뇌가 {\\fs72\\c&H00EEFF&}과부하{\\r} 걸려`,
  `Dialogue: 0,0:00:21.50,0:00:24.00,Center,,0,0,0,,{\\fad(250,150)\\fs46}{\\c&HFF88CC&}'잘 보이고 싶다'{\\r}는 욕구가\\N너무 강해지는 거거든`,
];

const ass3 = style3Header + style3Lines.join('\n') + '\n';
const assPath3 = path.join(outDir, 'dynamic3.ass');
fs.writeFileSync(assPath3, ass3);

// Render all 3 as short videos (3 seconds each showing multiple subtitle transitions)
const sourceVideo = 'C:/Users/james/Claude/2.ulsanwatda/source/Cherryblossom.MP4';

for (const [name, assPath] of [['dynamic1', assPath1], ['dynamic2', assPath2], ['dynamic3', assPath3]]) {
  const outFile = path.join(outDir, `${name}.mp4`);
  const escaped = assPath.replace(/\\/g, '/').replace(/:/g, '\\:');
  const cmd = `${FFMPEG} -y -ss 30 -t 24 -i "${sourceVideo}" -vf "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,ass='${escaped}'" -c:v libx264 -preset fast -crf 23 -an "${outFile}" 2>&1`;
  try {
    execSync(cmd, { timeout: 60000 });
    console.log(`${name}: OK`);
  } catch (e) {
    console.log(`${name}: FAILED`);
    console.log(e.stdout?.toString().split('\n').slice(-5).join('\n'));
  }
}

// Also render still frames at different timestamps to show variety
for (const [name, assPath] of [['dynamic1', assPath1], ['dynamic2', assPath2], ['dynamic3', assPath3]]) {
  for (const [sec, label] of [[1, 'a'], [5, 'b'], [13, 'c'], [18, 'd']]) {
    const outFile = path.join(outDir, `${name}_${label}.png`);
    const escaped = assPath.replace(/\\/g, '/').replace(/:/g, '\\:');
    const cmd = `${FFMPEG} -y -ss 30 -i "${sourceVideo}" -vf "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,ass='${escaped}'" -ss ${sec} -frames:v 1 "${outFile}" 2>&1`;
    try {
      execSync(cmd, { timeout: 30000 });
    } catch (e) {}
  }
}

console.log('\nDone! Check previews folder.');
