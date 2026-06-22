#!/usr/bin/env node
/**
 * Re-render all 20 videos from 2026-05-17 using own source footage
 * instead of Flux-generated images.
 *
 * Usage: node batch-rerender-0517.mjs [startIndex]
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { execSync } from 'child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONFIG = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));

const CHANNEL = 'ulsanwatda';
const WORKFILES_DIR = path.resolve(__dirname, '../2.ulsanwatda/videos/workfiles/workfiles');
const OUTPUT_DIR = path.resolve(__dirname, CONFIG.channels[CHANNEL].output_dir);
const SOURCE_DIR = path.resolve(__dirname, CONFIG.channels[CHANNEL].source_dir);

// Pick any source video as entry point — cmdRender will use ALL source videos for random clips
const sourceVideos = fs.readdirSync(SOURCE_DIR)
  .filter(f => /\.(mp4|mov)$/i.test(f) && !/_visuals\.mp4$/i.test(f));
if (sourceVideos.length === 0) {
  console.error('No source videos found in', SOURCE_DIR);
  process.exit(1);
}
const anySourceVideo = path.join(SOURCE_DIR, sourceVideos[0]);

// Find all 20260517 voice files
const voiceFiles = fs.readdirSync(WORKFILES_DIR)
  .filter(f => f.startsWith('20260517') && f.endsWith('_voice.mp3'))
  .sort();

console.log(`Found ${voiceFiles.length} voice files to re-render:\n`);
voiceFiles.forEach((f, i) => console.log(`  ${i + 1}. ${f.replace('_voice.mp3', '')}`));

const startIdx = parseInt(process.argv[2] || '0', 10);
if (startIdx > 0) {
  console.log(`\nResuming from index ${startIdx}...`);
}

async function main() {
  for (let i = startIdx; i < voiceFiles.length; i++) {
    const voiceFile = voiceFiles[i];
    const baseName = voiceFile.replace('_voice.mp3', '');
    const voicePath = path.join(WORKFILES_DIR, voiceFile);

    // Copy workfiles to output dir temporarily (cmdRender expects them there or alongside voice)
    const tempFiles = ['_voice.mp3', '_subtitle.srt', '_auto.ass', '_timestamps.json', '_script.txt'];
    for (const ext of tempFiles) {
      const src = path.join(WORKFILES_DIR, baseName + ext);
      const dst = path.join(OUTPUT_DIR, baseName + ext);
      if (fs.existsSync(src)) fs.copyFileSync(src, dst);
    }

    const tempVoicePath = path.join(OUTPUT_DIR, voiceFile);

    console.log(`\n${'='.repeat(60)}`);
    console.log(`[${i + 1}/${voiceFiles.length}] ${baseName}`);
    console.log(`${'='.repeat(60)}\n`);

    try {
      // Run render via CLI: render <channel> <video> <voice>
      execSync(`node "${path.join(__dirname, 'cli.js')}" render ${CHANNEL} "${anySourceVideo}" "${tempVoicePath}"`, {
        stdio: 'inherit',
        timeout: 600000,
        cwd: __dirname
      });
      console.log(`\n[${i + 1}/${voiceFiles.length}] DONE`);
    } catch (e) {
      console.error(`\n[${i + 1}/${voiceFiles.length}] FAILED: ${e.message}`);
      console.log(`Resume with: node batch-rerender-0517.mjs ${i}`);
    }
  }

  console.log(`\n${'='.repeat(60)}`);
  console.log(`ALL DONE! ${voiceFiles.length} videos re-rendered.`);
  console.log(`${'='.repeat(60)}`);
}

main();
