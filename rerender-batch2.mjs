#!/usr/bin/env node
import { execSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const videosDir = 'C:/Users/james/Claude/2.ulsanwatda/videos';
const source = 'C:/Users/james/Claude/2.ulsanwatda/source/IMG_2539.MP4';

const TOPICS = [
  '성공할_남자를_미리_알아보는_여자',
  '마지막까지_절대_배신하지_않는_남자',
  '책임감_있는_남자가_선택하는_여자',
  '바보온달이_대단한_이유',
  '남자를_성공시키는_여자',
  '이런_남자는_끝내_성공합니다',
  '여자가_헤어지고_죽도록_후회하는_남자',
  '성공할_남자를_버린_여자의_최후',
  '자신감_있는_남자들이_결국_성공하는_이유',
  '그_여자가_절대_못_잊는_남자',
];

let ok = 0, fail = 0;

for (let i = 0; i < TOPICS.length; i++) {
  const base = `20260521_${TOPICS[i]}`;
  const scriptPath = path.join(videosDir, `${base}_script.txt`);
  const voicePath = path.join(videosDir, `${base}_voice.mp3`);
  const finalPath = path.join(videosDir, `${base}_final.mp4`);

  // Skip if already rendered
  if (fs.existsSync(finalPath)) {
    console.log(`[${i+1}/${TOPICS.length}] SKIP (already done): ${TOPICS[i]}`);
    ok++;
    continue;
  }

  console.log(`\n[${i+1}/${TOPICS.length}] ${TOPICS[i]}`);

  try {
    // Voice (skip if already exists)
    if (!fs.existsSync(voicePath)) {
      console.log('  voice...');
      execSync(`node cli.js voice ulsanwatda "${scriptPath}"`, { cwd: __dirname, stdio: 'inherit', timeout: 120000 });
    } else {
      console.log('  voice: cached');
    }

    // Subtitle
    console.log('  subtitle...');
    execSync(`node cli.js subtitle ulsanwatda "${voicePath}"`, { cwd: __dirname, stdio: 'inherit', timeout: 60000 });

    // Render
    console.log('  render...');
    execSync(`node cli.js render ulsanwatda "${source}" "${voicePath}"`, { cwd: __dirname, stdio: 'inherit', timeout: 300000 });

    ok++;
  } catch (e) {
    console.error(`  FAILED: ${e.message.slice(0, 100)}`);
    fail++;
  }
}

console.log(`\n=== DONE: ${ok} ok, ${fail} failed ===`);
