#!/usr/bin/env node
/**
 * Produce 10 englishwatda videos — scripts already generated,
 * run voice → subtitle → flux → render for each.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { execSync } from 'child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const videosDir = path.resolve(__dirname, '../2.englishwatda/videos');

// Find all today's script files that don't have a matching final.mp4
const scripts = fs.readdirSync(videosDir)
  .filter(f => f.startsWith('20260521') && f.endsWith('_script.txt'))
  .sort();

console.log(`Found ${scripts.length} scripts to process:\n`);
scripts.forEach((f, i) => console.log(`  ${i + 1}. ${f.replace('_script.txt', '')}`));

const startIdx = parseInt(process.argv[2] || '0', 10);
if (startIdx > 0) console.log(`\nResuming from index ${startIdx}...`);

async function main() {
  for (let i = startIdx; i < scripts.length; i++) {
    const scriptFile = scripts[i];
    const baseName = scriptFile.replace('_script.txt', '');
    const scriptPath = path.join(videosDir, scriptFile);
    const finalPath = path.join(videosDir, `${baseName}_final.mp4`);

    // Skip if already rendered
    if (fs.existsSync(finalPath)) {
      console.log(`\n[${i + 1}/${scripts.length}] ${baseName} — already done, skipping`);
      continue;
    }

    console.log(`\n${'='.repeat(60)}`);
    console.log(`[${i + 1}/${scripts.length}] ${baseName}`);
    console.log(`${'='.repeat(60)}\n`);

    try {
      // Voice
      console.log('STEP 1/4: Voice...');
      execSync(`node "${path.join(__dirname, 'cli.js')}" voice englishwatda "${scriptPath}"`, {
        stdio: 'inherit', timeout: 120000, cwd: __dirname
      });

      const voicePath = scriptPath.replace('_script.txt', '_voice.mp3');

      // Subtitle
      console.log('\nSTEP 2/4: Subtitle...');
      execSync(`node "${path.join(__dirname, 'cli.js')}" subtitle englishwatda "${voicePath}"`, {
        stdio: 'inherit', timeout: 120000, cwd: __dirname
      });

      // Flux
      console.log('\nSTEP 3/4: Flux visuals...');
      execSync(`node "${path.join(__dirname, 'cli.js')}" flux englishwatda "${voicePath}"`, {
        stdio: 'inherit', timeout: 600000, cwd: __dirname
      });

      const visualsPath = path.join(__dirname, '../2.englishwatda/source', `${baseName}_visuals.mp4`);

      // Render
      console.log('\nSTEP 4/4: Render...');
      execSync(`node "${path.join(__dirname, 'cli.js')}" render englishwatda "${visualsPath}" "${voicePath}"`, {
        stdio: 'inherit', timeout: 600000, cwd: __dirname
      });

      console.log(`\n[${i + 1}/${scripts.length}] DONE`);
    } catch (e) {
      console.error(`\n[${i + 1}/${scripts.length}] FAILED: ${e.message}`);
      console.log(`Resume with: node batch-english-10.mjs ${i}`);
    }
  }

  console.log(`\n${'='.repeat(60)}`);
  console.log(`ALL DONE! ${scripts.length} videos processed.`);
  console.log(`${'='.repeat(60)}`);
}

main();
