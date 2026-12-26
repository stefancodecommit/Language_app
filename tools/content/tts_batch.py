"""Batch text-to-speech for course content (called by generate-audio.ts).

Reads a JSON list of jobs on stdin: {"out", "segments": [{"text", "voice", "speaker"?}]}. The
segments of a job (the lines of a dialogue) are read in turn, each with its own Piper voice, and
written as one Opus .ogg file. Voices are downloaded once into ~/.cache/langapp/piper.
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
    from piper_tts import PiperVoice, SynthesisConfig
    from piper_tts.download_voices import download_voice
except ImportError:
    from piper import PiperVoice, SynthesisConfig
    from piper.download_voices import download_voice

OPUS_RATE = 24000  # Opus supports 8/12/16/24/48 kHz
PAUSE = np.zeros(int(OPUS_RATE * 0.4), dtype=np.float32)  # between the lines of a text


def ensure_voice(name: str, cache: Path) -> Path:
    model = cache / f"{name}.onnx"
    if not model.exists():
        cache.mkdir(parents=True, exist_ok=True)
        download_voice(name, cache)
    return model


def speak(voice: PiperVoice, text: str, speaker: int | None) -> np.ndarray:
    chunks = list(voice.synthesize(text, SynthesisConfig(speaker_id=speaker)))
    rate = chunks[0].sample_rate
    audio = np.concatenate([c.audio_float_array for c in chunks])
    g = math.gcd(rate, OPUS_RATE)
    return resample_poly(audio, OPUS_RATE // g, rate // g).astype(np.float32)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--cache", default=str(Path.home() / ".cache" / "langapp" / "piper"))
    args = parser.parse_args()

    voices: dict[str, PiperVoice] = {}
    for job in json.load(sys.stdin):
        parts = []
        for segment in job["segments"]:
            name = segment["voice"]
            if name not in voices:
                voices[name] = PiperVoice.load(str(ensure_voice(name, Path(args.cache))))
            if parts:
                parts.append(PAUSE)
            parts.append(speak(voices[name], segment["text"], segment.get("speaker")))
        Path(job["out"]).parent.mkdir(parents=True, exist_ok=True)
        sf.write(job["out"], np.concatenate(parts), OPUS_RATE, format="OGG", subtype="OPUS")
        print(f"wrote {job['out']}", flush=True)


if __name__ == "__main__":
    main()
