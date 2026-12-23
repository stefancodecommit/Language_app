"""Batch text-to-speech for course content (called by generate-audio.ts).

Reads a JSON list of {"text", "out"} jobs on stdin, synthesises each with a Piper voice, and
writes Opus .ogg files. The voice is downloaded once into ~/.cache/langapp/piper.
"""
import argparse
import json
import math
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import resample_poly
try:  # piper-tts >= 1.4 renamed the package
    from piper_tts import PiperVoice
    from piper_tts.download_voices import download_voice
except ImportError:
    from piper import PiperVoice
    from piper.download_voices import download_voice

OPUS_RATE = 24000  # Opus supports 8/12/16/24/48 kHz


def ensure_voice(name: str, cache: Path) -> Path:
    model = cache / f"{name}.onnx"
    if not model.exists():
        cache.mkdir(parents=True, exist_ok=True)
        download_voice(name, cache)
    return model


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--voice", required=True)
    parser.add_argument("--cache", default=str(Path.home() / ".cache" / "langapp" / "piper"))
    args = parser.parse_args()

    jobs = json.load(sys.stdin)
    voice = PiperVoice.load(str(ensure_voice(args.voice, Path(args.cache))))
    for job in jobs:
        chunks = list(voice.synthesize(job["text"]))
        rate = chunks[0].sample_rate
        audio = np.concatenate([c.audio_float_array for c in chunks])
        g = math.gcd(rate, OPUS_RATE)
        audio = resample_poly(audio, OPUS_RATE // g, rate // g).astype(np.float32)
        Path(job["out"]).parent.mkdir(parents=True, exist_ok=True)
        sf.write(job["out"], audio, OPUS_RATE, format="OGG", subtype="OPUS")
        print(f"wrote {job['out']}", flush=True)


if __name__ == "__main__":
    main()
