#!/usr/bin/env node
import { execSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const topics = [
  '해변에서 쓰는 플러팅 영어',           // → english_neon
  '외국인 여자가 좋아하는 한국어 표현',    // → english_anime
  '클럽에서 번호 따는 영어 표현',         // → english_cinematic
];

const startIdx = parseInt(process.argv[2] || '0', 10);

async function main() {
  for (let i = startIdx; i < topics.length; i++) {
    const topic = topics[i];
    console.log(`\n${'='.repeat(60)}`);
    console.log(`[${i + 1}/${topics.length}] ${topic}`);
    console.log(`${'='.repeat(60)}\n`);

    try {
      execSync(`node "${path.join(__dirname, 'cli.js')}" all englishwatda "${topic}"`, {
        stdio: 'inherit',
        timeout: 900000,
        cwd: __dirname,
      });
      console.log(`\n[${i + 1}/${topics.length}] DONE\n`);
    } catch (e) {
      console.error(`\n[${i + 1}/${topics.length}] FAILED: ${e.message}`);
      console.log(`Resume with: node batch-english-test2.mjs ${i}`);
    }
  }

  console.log(`\n${'='.repeat(60)}`);
  console.log(`ALL DONE! ${topics.length} test videos produced.`);
  console.log(`${'='.repeat(60)}`);
}

main();
