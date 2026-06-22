import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const FFMPEG = '"C:/Users/james/AppData/Local/Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-8.1.1-full_build/bin/ffmpeg.exe"';
const outDir = 'C:/Users/james/Claude/2.watda-cli/previews';
if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

const styles = {
  'A_yellow_bold': {
    desc: 'Bold Yellow + Black Outline',
    style: "FontName=Arial,FontSize=18,Bold=1,PrimaryColour=&H00FFFF&,OutlineColour=&H000000&,Outline=3,Shadow=0,MarginV=60,Alignment=2"
  },
  'B_gradient_pink': {
    desc: 'Pink Glow + White Text',
    style: "FontName=Arial,FontSize=16,Bold=1,PrimaryColour=&HFFFFFF&,OutlineColour=&HFF00FF&,Outline=3,Shadow=2,ShadowColour=&H80FF69B4&,MarginV=60,Alignment=2"
  },
  'C_box_white': {
    desc: 'White Text + Black Box Background',
    style: "FontName=Arial,FontSize=14,Bold=1,PrimaryColour=&HFFFFFF&,BackColour=&H80000000&,BorderStyle=3,Outline=0,Shadow=0,MarginV=60,Alignment=2"
  },
  'D_neon_cyan': {
    desc: 'Neon Cyan + Dark Glow',
    style: "FontName=Arial,FontSize=16,Bold=1,PrimaryColour=&H00FFFF&,OutlineColour=&H00800000&,Outline=2,Shadow=3,ShadowColour=&H80FF8000&,MarginV=60,Alignment=2"
  },
  'E_coral_soft': {
    desc: 'Coral/Salmon + Soft Shadow',
    style: "FontName=Arial,FontSize=16,Bold=1,PrimaryColour=&H5F7FFF&,OutlineColour=&H00000000&,Outline=2,Shadow=2,ShadowColour=&H60000000&,MarginV=60,Alignment=2"
  },
  'F_white_thick': {
    desc: 'Clean White + Thick Black Outline (인스타 스타일)',
    style: "FontName=Arial,FontSize=18,Bold=1,PrimaryColour=&HFFFFFF&,OutlineColour=&H00000000&,Outline=4,Shadow=0,MarginV=60,Alignment=2"
  },
  'G_mint_box': {
    desc: 'Mint Box + Dark Text',
    style: "FontName=Arial,FontSize=14,Bold=1,PrimaryColour=&H00202020&,BackColour=&HB0B5BAA0&,BorderStyle=3,Outline=0,Shadow=0,MarginV=60,Alignment=2"
  },
  'H_sunset': {
    desc: 'Orange/Sunset + Deep Shadow',
    style: "FontName=Arial,FontSize=16,Bold=1,PrimaryColour=&H00A5FF&,OutlineColour=&H00003366&,Outline=3,Shadow=2,ShadowColour=&H80000044&,MarginV=60,Alignment=2"
  }
};

// Sample subtitle
const srt = `1
00:00:00,000 --> 00:00:03,000
좋아하는 사람 앞에서
말이 없어지는 심리

2
00:00:03,000 --> 00:00:05,000
그 사람 앞에서만
왜 이렇게 조용해지냐고
`;

const srtPath = path.join(outDir, 'sample.srt');
fs.writeFileSync(srtPath, srt);

const srtEscaped = srtPath.replace(/\\/g, '/').replace(/:/g, '\\:');

for (const [name, { desc, style }] of Object.entries(styles)) {
  const outFile = path.join(outDir, `${name}.png`);
  const cmd = `${FFMPEG} -y -f lavfi -i "color=c=0x1a1a2e:size=1080x1920:d=1" -vf "subtitles='${srtEscaped}':force_style='${style}'" -frames:v 1 "${outFile}" 2>&1`;
  try {
    execSync(cmd, { timeout: 15000 });
    console.log(`${name}: ${desc} -> OK`);
  } catch (e) {
    console.log(`${name}: FAILED - ${e.message.split('\n').pop()}`);
  }
}

console.log(`\nPreviews saved in: ${outDir}`);
