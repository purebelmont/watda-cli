#!/usr/bin/env node
/**
 * Batch: 통찰력 시리즈 8개 영상 생성
 * - 1,2번: 애니메 Flux 이미지
 * - 3-8번: 소스 영상 (기본)
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { execSync } from 'child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const configPath = path.join(__dirname, 'config.json');

// Topics
const ANIME_TOPICS = [
  '사람 읽는 사람이 왜 귀한지',
  '사람 읽는 사람이랑 사귀면 좋은점과 나쁜점',
];

const REGULAR_TOPICS = [
  '감 좋은 사람이 혼자 있고 싶어하는 진짜 이유',
  '사람 읽는 사람한테 절대 하면 안 되는 말',
  '센스 있는 척하는 사람 구별하는 법',
  '감 좋은 사람이 갑자기 연락 끊는 심리',
  '사람 읽는 사람이 제일 싫어하는 유형',
  '센스 있는 남자가 여자한테 하는 행동 다섯 가지',
];

function run(cmd) {
  try {
    execSync(cmd, { stdio: 'inherit', cwd: __dirname, timeout: 600000 });
    return true;
  } catch (e) {
    console.error(`\n!!! FAILED: ${cmd}\n${e.message}\n`);
    return false;
  }
}

async function main() {
  const startTime = Date.now();
  const results = [];

  // === PHASE 1: Anime Flux videos (1, 2) ===
  console.log('\n========================================');
  console.log('PHASE 1: Anime Flux videos (2개)');
  console.log('========================================\n');

  // Backup original config
  const originalConfig = fs.readFileSync(configPath, 'utf8');
  const config = JSON.parse(originalConfig);

  // Add anime settings to ulsanwatda
  config.channels.ulsanwatda.style_preset = 'dating';
  config.channels.ulsanwatda.image_provider = 'together';
  config.channels.ulsanwatda.style_suffix = ', anime style illustration, soft cel shading, vibrant neon pink and warm amber color palette, dreamy glow effects, Korean webtoon aesthetic, beautiful detailed expressive eyes, clean linework, warm moody lighting, vertical 9:16, NO text, NO letters, NO signs, NO writing, NO logo';
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
  console.log('Config updated: ulsanwatda -> anime flux mode\n');

  for (let i = 0; i < ANIME_TOPICS.length; i++) {
    const topic = ANIME_TOPICS[i];
    console.log(`\n[${ i + 1}/8] (ANIME) ${topic}`);
    console.log('─'.repeat(50));
    const ok = run(`node cli.js all ulsanwatda "${topic}"`);
    results.push({ topic, type: 'anime', ok });
  }

  // Restore original config
  fs.writeFileSync(configPath, originalConfig);
  console.log('\nConfig restored: ulsanwatda -> original (source video mode)\n');

  // === PHASE 2: Regular source video (3-8) ===
  console.log('\n========================================');
  console.log('PHASE 2: Source video (6개)');
  console.log('========================================\n');

  for (let i = 0; i < REGULAR_TOPICS.length; i++) {
    const topic = REGULAR_TOPICS[i];
    console.log(`\n[${i + 3}/8] (SOURCE) ${topic}`);
    console.log('─'.repeat(50));
    const ok = run(`node cli.js all ulsanwatda "${topic}"`);
    results.push({ topic, type: 'source', ok });
  }

  // === Summary ===
  const elapsed = ((Date.now() - startTime) / 1000 / 60).toFixed(1);
  console.log('\n========================================');
  console.log(`BATCH COMPLETE — ${elapsed}분 소요`);
  console.log('========================================\n');
  results.forEach((r, i) => {
    console.log(`  ${r.ok ? 'OK' : 'FAIL'} [${i + 1}] (${r.type}) ${r.topic}`);
  });
  console.log('');

  const failed = results.filter(r => !r.ok);
  if (failed.length > 0) {
    console.log(`${failed.length}개 실패. 위 로그 확인.`);
    process.exit(1);
  }
}

main();
