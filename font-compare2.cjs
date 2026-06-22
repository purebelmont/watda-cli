const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');

const UFONTS = 'C:/Users/james/AppData/Local/Microsoft/Windows/Fonts';
const OUT = 'C:/Users/james/Claude/watda-cli/previews';

const fonts = [
  { name: '1. Malgun Gothic', file: 'C:/Windows/Fonts/malgunbd.ttf', color: '#00BBFF' },
  { name: '2. Pretendard Bold', file: `${UFONTS}/Pretendard-Bold.otf`, color: '#FF69B4' },
  { name: '3. GmarketSans Bold', file: `${UFONTS}/GmarketSansBold.ttf`, color: '#00FFAA' },
  { name: '4. Cafe24 Surround', file: `${UFONTS}/Cafe24Surround.ttf`, color: '#FFAA44' },
  { name: '5. Noto Sans KR', file: 'C:/Windows/Fonts/NotoSansKR-VF.ttf', color: '#5F7FFF' },
  { name: '6. HanSantteutDotum', file: 'C:/Windows/Fonts/HanSantteutDotum-Bold.ttf', color: '#FF88CC' },
  { name: '7. HANBatang Bold', file: 'C:/Windows/Fonts/HANBatangB.ttf', color: '#00DDFF' },
];

(async () => {
  const browser = await puppeteer.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: 'new'
  });

  for (let i = 0; i < fonts.length; i++) {
    const f = fonts[i];
    const page = await browser.newPage();
    await page.setViewport({ width: 1080, height: 320 });

    const buf = fs.readFileSync(f.file);
    const b64 = buf.toString('base64');
    const ext = path.extname(f.file).slice(1);
    const format = ext === 'otf' ? 'opentype' : 'truetype';

    const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><style>
      @font-face { font-family: 'MyFont'; src: url(data:font/${ext};base64,${b64}) format('${format}'); }
      body { background:#1a1a2e; margin:0; padding:30px 50px; width:1080px; height:320px; box-sizing:border-box; }
      .name { font-family:MyFont; font-size:28px; color:#777; margin-bottom:8px; }
      .white { font-family:MyFont; font-size:60px; color:white; text-shadow:3px 3px 8px rgba(0,0,0,0.9); }
      .color { font-family:MyFont; font-size:60px; color:${f.color}; text-shadow:3px 3px 8px rgba(0,0,0,0.9); }
    </style></head><body>
      <div class="name">${f.name}</div>
      <div class="white">좋아하는 사람 앞에서</div>
      <div class="color">말문이 막힌 적 있지?</div>
    </body></html>`;

    await page.setContent(html, { waitUntil: 'domcontentloaded', timeout: 10000 });
    await new Promise(r => setTimeout(r, 500));
    await page.screenshot({ path: `${OUT}/font_${i+1}.png` });
    await page.close();
    console.log(`${f.name}: OK`);
  }

  await browser.close();
  console.log('Done');
})();
