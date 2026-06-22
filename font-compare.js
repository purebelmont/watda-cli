import { execSync } from 'child_process';
import path from 'path';

const FFMPEG = 'C:/Users/james/AppData/Local/Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-8.1.1-full_build/bin/ffmpeg.exe';
const OUT = 'C:/Users/james/Claude/2.watda-cli/previews';
const UFONTS = 'C:/Users/james/AppData/Local/Microsoft/Windows/Fonts';

const fonts = [
  { name: '1. Malgun Gothic', file: 'C:/Windows/Fonts/malgunbd.ttf', color: '00BBFF' },
  { name: '2. Pretendard Bold', file: `${UFONTS}/Pretendard-Bold.otf`, color: 'FF69B4' },
  { name: '3. GmarketSans Bold', file: `${UFONTS}/GmarketSansBold.ttf`, color: '00FFAA' },
  { name: '4. Cafe24 Surround', file: `${UFONTS}/Cafe24Surround.ttf`, color: 'FFAA44' },
  { name: '5. Noto Sans KR', file: 'C:/Windows/Fonts/NotoSansKR-VF.ttf', color: '5F7FFF' },
  { name: '6. HanDotum Bold', file: 'C:/Windows/Fonts/HANDotumB.ttf', color: '00DDFF' },
  { name: '7. HanSantteutDotum', file: 'C:/Windows/Fonts/HanSantteutDotum-Bold.ttf', color: 'FF88CC' },
];

const sample = '좋아하는 사람 앞에서 말문이 막힌';
const spacing = 230;
const startY = 100;

const filters = fonts.map((f, i) => {
  const y1 = startY + i * spacing;
  const y2 = y1 + 80;
  const fp = f.file.replace(/\\/g, '/').replace(/:/g, '\\:');
  return [
    `drawtext=fontfile='${fp}':text='${f.name}':fontsize=48:fontcolor=white:borderw=3:bordercolor=black:x=(w-tw)/2:y=${y1}`,
    `drawtext=fontfile='${fp}':text='${sample}':fontsize=56:fontcolor=0x${f.color}:borderw=4:bordercolor=black:x=(w-tw)/2:y=${y2}`
  ].join(',');
}).join(',');

const cmd = `"${FFMPEG}" -y -f lavfi -i "color=c=0x1a1a2e:size=1080x1920:d=1" -vf "${filters}" -frames:v 1 "${OUT}/font_compare.png"`;

try {
  execSync(cmd, { stdio: 'inherit', timeout: 15000 });
  console.log('Done: previews/font_compare.png');
} catch (e) {
  console.error('Failed');
}
