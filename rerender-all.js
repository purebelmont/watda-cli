import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

const VIDEOS_DIR = 'C:/Users/james/Claude/2.ulsanwatda/videos';
const ARCHIVE = path.join(VIDEOS_DIR, 'archive');
const RENDER_SCRIPT = 'C:/Users/james/Claude/2.watda-cli/render-synced.js';

// Find all timestamps files (these have matching voice + script)
const timestamps = fs.readdirSync(ARCHIVE)
  .filter(f => f.endsWith('_timestamps.json'));

console.log(`Found ${timestamps.length} videos to re-render\n`);

let done = 0;
let failed = 0;

for (const tsFile of timestamps) {
  const base = tsFile.replace('_timestamps.json', '');
  const scriptFile = `${base}_script.txt`;
  const voiceFile = `${base}_voice.mp3`;

  const scriptSrc = path.join(ARCHIVE, 'scripts', scriptFile);
  const voiceSrc = path.join(ARCHIVE, 'voice', voiceFile);
  const tsSrc = path.join(ARCHIVE, tsFile);

  if (!fs.existsSync(scriptSrc) || !fs.existsSync(voiceSrc)) {
    console.log(`SKIP: ${base} (missing files)`);
    failed++;
    continue;
  }

  // Copy to videos dir temporarily
  const scriptDst = path.join(VIDEOS_DIR, scriptFile);
  const voiceDst = path.join(VIDEOS_DIR, voiceFile);
  const tsDst = path.join(VIDEOS_DIR, tsFile);

  fs.copyFileSync(scriptSrc, scriptDst);
  fs.copyFileSync(voiceSrc, voiceDst);
  fs.copyFileSync(tsSrc, tsDst);

  try {
    console.log(`[${done + 1}/${timestamps.length}] ${base}...`);
    execSync(`node "${RENDER_SCRIPT}" "${scriptDst}"`, { stdio: ['ignore', 'ignore', 'ignore'], timeout: 300000 });
    done++;
    console.log(`  OK`);
  } catch (e) {
    console.log(`  FAILED`);
    failed++;
  }

  // Cleanup temp files
  try { fs.unlinkSync(scriptDst); } catch {}
  try { fs.unlinkSync(voiceDst); } catch {}
  try { fs.unlinkSync(tsDst); } catch {}
}

console.log(`\nDone! ${done} rendered, ${failed} failed`);
