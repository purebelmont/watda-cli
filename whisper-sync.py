import whisper
import json
import sys
import os
import io

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding='utf-8')

def transcribe_with_timing(audio_path, output_path):
    print(f"Loading Whisper model (base)...")
    model = whisper.load_model("base")

    print(f"Transcribing: {os.path.basename(audio_path)}")
    result = model.transcribe(audio_path, language="ko", word_timestamps=True)

    # Extract word-level timing
    segments = []
    for seg in result["segments"]:
        for word in seg.get("words", []):
            segments.append({
                "text": word["word"].strip(),
                "start": round(word["start"], 2),
                "end": round(word["end"], 2)
            })

    # Also save segment-level for subtitle grouping
    subtitle_segments = []
    for seg in result["segments"]:
        subtitle_segments.append({
            "text": seg["text"].strip(),
            "start": round(seg["start"], 2),
            "end": round(seg["end"], 2)
        })

    output = {
        "words": segments,
        "segments": subtitle_segments,
        "duration": result.get("duration", 0)
    }

    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(output, f, ensure_ascii=False, indent=2)

    print(f"Found {len(segments)} words, {len(subtitle_segments)} segments")
    print(f"Saved: {output_path}")

    # Preview first 10 segments
    for s in subtitle_segments[:10]:
        print(f"  [{s['start']:.1f}s - {s['end']:.1f}s] {s['text']}")
    if len(subtitle_segments) > 10:
        print(f"  ... +{len(subtitle_segments)-10} more")

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python whisper-sync.py <audio.mp3> [output.json]")
        sys.exit(1)

    audio = sys.argv[1]
    output = sys.argv[2] if len(sys.argv) >= 3 else audio.replace(".mp3", "_whisper.json")
    transcribe_with_timing(audio, output)
