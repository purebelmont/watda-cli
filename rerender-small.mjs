#!/usr/bin/env node
import { execSync } from 'child_process';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const videosDir = 'C:/Users/james/Claude/2.ulsanwatda/videos';
const workDir = path.join(videosDir, 'workfiles');
const source = 'C:/Users/james/Claude/2.ulsanwatda/source/IMG_2539.MP4';

const TOPICS = [
  '내가_원하는_여자를_얻는_방법',
  '여자가_끌리는_남자의_공통점',
  '연애_고수가_절대_안_하는_행동',
  '미녀와_야수',
  '여자가_죽도록_사랑하는_남자',
  '자신감_있는_남자들이_결국_성공하는_이유',
];

const EXTS = ['_script.txt', '_voice.mp3', '_timestamps.json', '_auto.ass', '_subtitle.srt'];
let ok = 0, fail = 0;

for (let i = 0; i < TOPICS.length; i++) {
  const base = `20260521_${TOPICS[i]}`;
  console.log(`\n[${i+1}/${TOPICS.length}] ${TOPICS[i]}`);

  // Restore from workfiles if needed
  for (const ext of EXTS) {
    const src = path.join(workDir, base + ext);
    const dst = path.join(videosDir, base + ext);
    if (fs.existsSync(src) && !fs.existsSync(dst)) {
      fs.copyFileSync(src, dst);
    }
  }

  // Delete old final
  const finalPath = path.join(videosDir, base + '_final.mp4');
  if (fs.existsSync(finalPath)) fs.unlinkSync(finalPath);

  try {
    const voicePath = path.join(videosDir, base + '_voice.mp3');
    execSync(`node cli.js render ulsanwatda "${source}" "${voicePath}"`, {
      cwd: __dirname, stdio: 'inherit', timeout: 300000
    });
    ok++;
  } catch (e) {
    console.error(`  FAILED: ${e.message.slice(0, 100)}`);
    fail++;
  }
}

console.log(`\n=== DONE: ${ok} ok, ${fail} failed ===`);
