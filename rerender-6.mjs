#!/usr/bin/env node
/**
 * Re-render 3-8번 (소스 영상 사용, API 호출 없음)
 * 1. workfiles → videos 로 복원
 * 2. watda render 실행 (FFmpeg only)
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { execSync } from 'child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const videosDir = 'C:/Users/james/Claude/2.ulsanwatda/videos';
const workDir = path.join(videosDir, 'workfiles');

const BASES = [
  '20260521_감_좋은_사람이_혼자_있고_싶어하는_진짜_이유',
  '20260521_사람_읽는_사람한테_절대_하면_안_되는_말',
  '20260521_센스_있는_척하는_사람_구별하는_법',
  '20260521_감_좋은_사람이_갑자기_연락_끊는_심리',
  '20260521_사람_읽는_사람이_제일_싫어하는_유형',
  '20260521_센스_있는_남자가_여자한테_하는_행동_다섯_가지',
];

const EXTS = ['_script.txt', '_voice.mp3', '_timestamps.json', '_auto.ass', '_subtitle.srt'];

console.log('=== RE-RENDER 6 VIDEOS (source footage) ===\n');

// Step 1: Restore workfiles
for (const base of BASES) {
  for (const ext of EXTS) {
    const src = path.join(workDir, base + ext);
    const dst = path.join(videosDir, base + ext);
    if (fs.existsSync(src) && !fs.existsSync(dst)) {
      fs.copyFileSync(src, dst);
    }
  }
}
console.log('Workfiles restored.\n');

// Step 2: Render each
let ok = 0, fail = 0;
for (let i = 0; i < BASES.length; i++) {
  const base = BASES[i];
  const voicePath = path.join(videosDir, base + '_voice.mp3');
  console.log(`[${i + 3}/8] Rendering: ${base.replace(/^\d+_/, '')}`);

  // Delete old final to force re-render
  const oldFinal = path.join(videosDir, base + '_final.mp4');
  if (fs.existsSync(oldFinal)) fs.unlinkSync(oldFinal);

  try {
    // Pass any non-visuals source video; render will auto-gather all from source_dir
    execSync(`node cli.js render ulsanwatda "C:/Users/james/Claude/2.ulsanwatda/source/IMG_2539.MP4" "${voicePath}"`, {
      stdio: 'inherit',
      cwd: __dirname,
      timeout: 300000,
    });
    ok++;
  } catch (e) {
    console.error(`FAILED: ${e.message}\n`);
    fail++;
  }
}

console.log(`\n=== DONE: ${ok} ok, ${fail} failed ===`);
