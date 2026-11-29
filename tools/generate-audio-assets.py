"""Synthesize original royalty-free 16-bit PCM WAV assets for Arrow Atlas."""
import hashlib
import math
import struct
import wave
from pathlib import Path

root = Path(__file__).resolve().parents[1]
assets = root / "app" / "src" / "main" / "assets"
doc_path = root / "docs" / "audio" / "ASSET_PROVENANCE.md"
SR = 22050
TAIL_FADE_S = 0.008

def tail_fade(t, d):
    # Raised-cosine gain over the last 8 ms so a one-shot ends at zero instead of stepping to silence (click).
    r = (d - t) / TAIL_FADE_S
    return 1.0 if r >= 1.0 else 0.5 - 0.5 * math.cos(math.pi * max(0.0, r))

def write_wav(name, duration_s, sample_fn, fade_out=True):
    out_path = assets / name
    n = int(SR * duration_s)
    frames = bytearray()
    for i in range(n):
        t = i / SR
        v = sample_fn(t, duration_s) * (tail_fade(t, duration_s) if fade_out else 1.0)
        v = max(-0.98, min(0.98, v))
        frames += struct.pack("<h", int(v * 32767))
    with wave.open(str(out_path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(bytes(frames))
    digest = hashlib.sha256(out_path.read_bytes()).hexdigest()
    return out_path.stat().st_size, digest

specs = [
    ("sfx_tap.wav", 0.045, "Soft percussive click", lambda t, d: 0.45 * math.sin(2 * math.pi * (420 - 160 * (t / d)) * t) * math.exp(-t * 65)),
    ("sfx_escape.wav", 0.140, "Clear ascending pluck", lambda t, d: 0.40 * math.sin(2 * math.pi * (440 + 260 * (t / d)) * t) * min(1.0, t / 0.01) * math.exp(-t * 18)),
    ("sfx_blocked.wav", 0.130, "Damped wooden recoil thud", lambda t, d: 0.45 * (math.sin(2 * math.pi * 165 * t) + 0.4 * math.sin(2 * math.pi * 110 * t)) * math.exp(-t * 24)),
    ("sfx_breakthrough.wav", 0.220, "Two-note breakthrough interval", lambda t, d: (0.38 * math.sin(2 * math.pi * 523.25 * t) * math.exp(-t * 14)) + (0.35 * math.sin(2 * math.pi * 783.99 * max(0.0, t - 0.05)) * math.exp(-max(0.0, t - 0.05) * 12) if t >= 0.05 else 0.0)),
    ("sfx_won.wav", 0.360, "Three-note major triad completion", lambda t, d: sum(0.28 * math.sin(2 * math.pi * f * max(0.0, t - off)) * math.exp(-max(0.0, t - off) * 9) for f, off in [(523.25, 0.0), (659.25, 0.09), (783.99, 0.18)] if t >= off)),
    # 261.5 Hz and 392.5 Hz complete exactly 523 and 785 cycles in 2.000 s, so the loop is periodic with no fade or seam.
    ("ambient_calm.wav", 2.000, "Seamless warm C5/G5 pad loop", lambda t, d: 0.10 * (math.sin(2 * math.pi * 261.5 * t) + 0.5 * math.sin(2 * math.pi * 392.5 * t))),
]

rows = []
for name, dur, desc, fn in specs:
    size, sha = write_wav(name, dur, fn, fade_out=not name.startswith("ambient"))
    rows.append((name, dur, size, sha, desc))
    print(f"{name}: {size} bytes sha256={sha[:16]}...")

doc = [
    "# Audio Asset Provenance & Licensing",
    "",
    "All audio assets bundled in `app/src/main/assets/` are 100% original procedural waveforms synthesized at 22,050 Hz, 16-bit mono PCM WAV by `tools/generate-audio-assets.py` for Arrow Atlas (`studio.arrowpuzzle.game`).",
    "",
    "- **License**: Original Project Work / CC0 1.0 Universal (no third-party samples or copyrighted recordings).",
    "",
    "| Asset File | Duration (s) | Bytes | SHA-256 | Description |",
    "|---|---:|---:|---|---|",
]
for name, dur, size, sha, desc in rows:
    doc.append(f"| `{name}` | `{dur:.3f}` | `{size}` | `{sha}` | {desc} |")
doc_path.parent.mkdir(parents=True, exist_ok=True)
doc_path.write_text("\n".join(doc) + "\n", encoding="utf8")
print("WROTE", doc_path)
