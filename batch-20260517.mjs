#!/usr/bin/env node
/**
 * Batch pipeline: voice → subtitle → flux → render for 20 pre-written scripts.
 * Scripts already exist in ../2.ulsanwatda/videos/workfiles/
 * Usage: node batch-20260517.mjs [start_index]
 *   start_index: 0-based, resume from this script (default: 0)
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { execSync } from 'child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONFIG = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));

const CHANNEL = 'ulsanwatda';
const WORKFILES_DIR = path.resolve(__dirname, '../2.ulsanwatda/videos/workfiles');

// All 20 scripts from today
const SCRIPTS = [
  '20260517_남자_바람의_심리_script.txt',
  '20260517_여자_바람의_심리_script.txt',
  '20260517_이_남자의_쌔한_느낌은_뭘까_script.txt',
  '20260517_이_여자의_쌔한_느낌은_뭘까_script.txt',
  '20260517_남자가_바람필때_하는_행동_script.txt',
  '20260517_여자가_바람필때_하는_행동_script.txt',
  '20260517_남자가_갑자기_연락이_뜸해졌다면_script.txt',
  '20260517_여자가_갑자기_연락이_뜸해졌다면_script.txt',
  '20260517_여자가_남자를_존중할때_하는_행동_script.txt',
  '20260517_남자가_여자를_존중할때_하는_행동_script.txt',
  '20260517_진짜_사랑과_집착의_차이_script.txt',
  '20260517_이별_후_먼저_연락하면_안_되는_이유_script.txt',
  '20260517_썸_타다가_관계가_끝나는_이유_script.txt',
  '20260517_연애_초반에_절대_하면_안_되는_실수_script.txt',
  '20260517_상대가_나를_시험하고_있다는_신호_script.txt',
  '20260517_권태기가_오는_진짜_이유_script.txt',
  '20260517_남자가_진심일때와_놀때의_차이_script.txt',
  '20260517_여자가_마음_접었을때_하는_행동_script.txt',
  '20260517_감정적_가스라이팅_알아채는_법_script.txt',
  '20260517_헤어지자는_말에_숨겨진_진짜_의미_script.txt',
];

// Pre-written prompts (use instead of Haiku-generated ones)
const PROMPTS_DIR = WORKFILES_DIR; // prompts_preview.txt files are here

const startIdx = parseInt(process.argv[2] || '0', 10);
console.log(`\n=== BATCH PIPELINE: ${SCRIPTS.length} videos ===`);
console.log(`Starting from index: ${startIdx}\n`);

// Dynamically import cli functions
// We'll call cli.js commands via child_process to keep it simple
const CLI_PATH = path.join(__dirname, 'cli.js');

function run(cmd) {
  console.log(`\n> ${cmd}\n`);
  try {
    execSync(cmd, { stdio: 'inherit', timeout: 600000, cwd: __dirname });
    return true;
  } catch (e) {
    console.error(`Command failed: ${e.message}`);
    return false;
  }
}

async function processScript(idx, scriptFile) {
  const scriptPath = path.join(WORKFILES_DIR, scriptFile);
  if (!fs.existsSync(scriptPath)) {
    console.error(`Script not found: ${scriptPath}`);
    return false;
  }

  const baseName = scriptFile.replace('_script.txt', '');
  const voicePath = path.join(WORKFILES_DIR, `${baseName}_voice.mp3`);
  const visualsName = `${baseName}_visuals.mp4`;

  console.log(`\n${'='.repeat(60)}`);
  console.log(`[${idx + 1}/${SCRIPTS.length}] ${baseName}`);
  console.log(`${'='.repeat(60)}`);

  // Step 1: Voice (skip if already exists)
  if (fs.existsSync(voicePath)) {
    console.log(`Voice already exists, skipping: ${voicePath}`);
  } else {
    console.log('\nSTEP 1/4: Generating voice...');
    const ok = run(`node "${CLI_PATH}" voice ${CHANNEL} "${scriptPath}"`);
    if (!ok) return false;
  }

  // Step 2: Subtitle (skip if already exists)
  const assPath = path.join(WORKFILES_DIR, `${baseName}_auto.ass`);
  if (fs.existsSync(assPath)) {
    console.log(`Subtitle already exists, skipping: ${assPath}`);
  } else {
    console.log('\nSTEP 2/4: Generating subtitles...');
    const ok = run(`node "${CLI_PATH}" subtitle ${CHANNEL} "${voicePath}"`);
    if (!ok) return false;
  }

  // Step 3: Flux visuals
  const sourceDir = path.resolve(__dirname, CONFIG.channels[CHANNEL].source_dir);
  const visualsPath = path.join(sourceDir, visualsName);
  if (fs.existsSync(visualsPath)) {
    console.log(`Visuals already exists, skipping: ${visualsPath}`);
  } else {
    console.log('\nSTEP 3/4: Generating Flux visuals...');
    const ok = run(`node "${CLI_PATH}" flux ${CHANNEL} "${voicePath}"`);
    if (!ok) return false;
  }

  // Step 4: Render final
  const outputDir = path.resolve(__dirname, CONFIG.channels[CHANNEL].output_dir);
  const finalPath = path.join(outputDir, `${baseName}_final.mp4`);
  // Check workfiles too (render auto-moves files)
  const finalInWork = path.join(outputDir, 'workfiles', `${baseName}_final.mp4`);
  if (fs.existsSync(finalPath) || fs.existsSync(finalInWork)) {
    console.log(`Final video already exists, skipping`);
  } else {
    // Find the visuals file
    let videoFile = visualsPath;
    if (!fs.existsSync(videoFile)) {
      // Check if it was moved
      const altPath = path.join(WORKFILES_DIR, visualsName);
      if (fs.existsSync(altPath)) videoFile = altPath;
    }
    if (!fs.existsSync(videoFile)) {
      console.error(`Visuals not found: ${videoFile}`);
      return false;
    }
    console.log('\nSTEP 4/4: Rendering final video...');
    const ok = run(`node "${CLI_PATH}" render ${CHANNEL} "${videoFile}" "${voicePath}"`);
    if (!ok) return false;
  }

  console.log(`\n✓ [${idx + 1}/${SCRIPTS.length}] DONE: ${baseName}`);
  return true;
}

// Main
let completed = 0;
let failed = 0;

for (let i = startIdx; i < SCRIPTS.length; i++) {
  const ok = await processScript(i, SCRIPTS[i]);
  if (ok) completed++;
  else {
    failed++;
    console.error(`\n⚠ Failed at index ${i}: ${SCRIPTS[i]}`);
    console.error(`Resume with: node batch-20260517.mjs ${i}`);
    // Continue to next instead of stopping
  }
}

console.log(`\n${'='.repeat(60)}`);
console.log(`BATCH COMPLETE: ${completed} succeeded, ${failed} failed out of ${SCRIPTS.length - startIdx}`);
console.log(`${'='.repeat(60)}\n`);
