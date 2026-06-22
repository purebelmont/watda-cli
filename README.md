# watda-cli

A command-line pipeline that turns a one-line topic into a finished vertical video — script, narration, synced subtitles, AI visuals, and final render — for short-form social channels (Instagram Reels / YouTube Shorts).

I built this to run several content channels end-to-end without touching a video editor. One command (`watda all <channel> <topic>`) produces a publish-ready `.mp4`.

```
topic ──▶ SCRIPT ──▶ VOICE ──▶ SUBTITLES ──▶ VISUALS ──▶ RENDER ──▶ video.mp4
         (Claude)  (ElevenLabs) (char-synced)  (FLUX etc.)  (FFmpeg)
```

## Why it's interesting (the engineering)

- **Multi-provider image generation with automatic fallback.** Image requests route across **FAL FLUX, Google Imagen 3, Together AI, and Pollinations** with per-provider concurrency limits, exponential-backoff retries, and graceful failover, so one provider being down or rate-limited never stops a render. (`flux.js`)
- **Character-level subtitle sync.** Subtitles aren't timed by naive word-count proportion. The pipeline pulls **per-character timestamps** from the TTS engine and builds the `.srt`/`.ass` from them, so captions land on the spoken syllable. (`cmdSubtitle`)
- **Production prompt engineering.** Each channel has a tuned system prompt with hard constraints the downstream stages depend on — exact character-count windows (e.g. 580–700 chars ≈ 90s), TTS-safe formatting (no emoji/brackets, numbers spelled out in Hangul so the voice reads them correctly), and a fixed narrative structure. This is the difference between "an LLM wrote some text" and "text that renders into a usable video every time."
- **Channel abstraction.** Adding a channel is a JSON entry (voice, language, image provider, style preset, I/O dirs) — see `config.example.json`. The same engine drives Korean dating-psychology, English-learning, and AI-news channels.
- **Zero heavy dependencies.** Pure Node ESM + one SDK; everything else (ElevenLabs, the image providers, FFmpeg) is called directly over `fetch`/CLI.

## Stack

Node.js (ES modules) · Anthropic Claude API · ElevenLabs TTS · FAL / Imagen / Together / Pollinations image APIs · FFmpeg/FFprobe.

## Commands

```
watda script   <channel> <topic> [--short]      Generate the narration script (Claude)
watda voice    <channel> <script.txt>           Generate TTS audio (ElevenLabs)
watda subtitle <channel> <voice.mp3>            Build character-synced subtitles
watda flux     <channel> <voice.mp3>            Generate AI visuals (FLUX / Imagen / Together / Pollinations)
watda render   <channel> <video.mp4> <voice.mp3> Combine video + audio + subtitles
watda carousel <channel> <topic>                Generate Instagram carousel slides
watda all      <channel> <topic> [video.mp4]    Run the full pipeline

watda channels                                  List configured channels
watda voices                                    List available TTS voices
```

Example:

```bash
watda all aiwatda "GPT-5 출시 소식" ./footage.mp4
```

## Setup

```bash
npm install
cp config.example.json config.json   # then fill in your own API keys
# install FFmpeg and make sure ffmpeg/ffprobe are on PATH
node cli.js channels                  # verify config
```

> **`config.json` holds API keys and is gitignored — never commit it.** Use `config.example.json` as the template.

## Status

Drives live short-form channels. This is a working production tool, not a demo; the repo excludes generated media, source footage, and credentials.
