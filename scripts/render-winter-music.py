"""Render two original Winter Wishes arrangements as mono PCM WAV."""
from pathlib import Path
import wave

import numpy as np

RATE = 22050
TRACKS = {
    "candle-piano": (
        0.64, False,
        [(48, 55, 59, 64), (45, 52, 55, 60), (41, 48, 53, 57),
         (43, 50, 55, 62), (52, 55, 59, 64), (45, 52, 57, 60),
         (41, 48, 53, 60), (43, 50, 57, 62), (48, 55, 60, 64)],
        [(76, 74, 71), (72, None, 67), (69, 72, 76), (74, None, 67),
         (71, 76, 79), (77, 76, 72), (69, 72, 65), (74, 71, None), (72, None, None)],
    ),
    "snow-box": (
        0.58, True,
        [(50, 57, 62, 65), (46, 53, 57, 62), (53, 60, 64, 69),
         (48, 55, 60, 64), (50, 57, 60, 65), (46, 53, 58, 62),
         (55, 62, 65, 70), (45, 52, 57, 64), (50, 57, 62, 65)],
        [(81, 77, 74), (77, 81, 84), (84, None, 81), (79, 76, None),
         (77, 74, 72), (74, 77, 82), (81, 77, 79), (76, None, 73), (74, None, None)],
    ),
}


def note(pitch, duration, music_box):
    t = np.arange(int(duration * RATE)) / RATE
    phase = 2 * np.pi * 440 * t * 2 ** ((pitch - 69) / 12)
    partials = (1.0, 2.003, 3.005, 4.04)
    weights = (1, .27, .09, .035) if music_box else (1, .43, .18, .11)
    decay = (1.7, 3.5, 5.5, 7.5) if music_box else (1.9, 3.7, 7, 11)
    attack = 1 - np.exp(-t * (115 if music_box else 64))
    tail = np.minimum(1, (duration - t) * 8)
    return sum(w * np.sin(phase * p) * np.exp(-t * d)
               for p, w, d in zip(partials, weights, decay)) * attack * tail


def render(destination, beat, music_box, harmony, melody):
    bar = beat * 4
    output = np.zeros(int((len(harmony) * bar + .7) * RATE))

    def mix(pitch, time, gain, duration):
        start = int(time * RATE)
        voice = note(pitch, min(duration, (len(output)-start)/RATE), music_box)
        output[start:start+len(voice)] += voice * gain

    for i, (chord, line) in enumerate(zip(harmony, melody)):
        for offset, j in zip((0, .5, 1.5, 2.25, 3), (0, 1, 2, 3, 1)):
            mix(chord[j], (i*4 + offset)*beat, .11 if j == 0 else .065, 2.1)
        for offset, pitch in zip((.2, 1.3, 2.6), line):
            if pitch is not None:
                mix(pitch, (i*4 + offset)*beat, .16, 2.5)
    for seconds, strength in ((.079, .13), (.171, .10), (.317, .07)):
        delay = round(seconds * RATE)
        output[delay:] += output[:-delay] * strength
    fade = np.linspace(0, 1, int(RATE * .35))
    output[:len(fade)] *= fade
    fade = np.linspace(1, 0, RATE)
    output[-len(fade):] *= fade
    output *= .28 / max(abs(output))
    with wave.open(str(destination), "wb") as file:
        file.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
        file.writeframes((output * 32767).astype("<i2").tobytes())


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[1] / "public" / "music"
    root.mkdir(parents=True, exist_ok=True)
    for name, settings in TRACKS.items():
        render(root / (name + ".wav"), *settings)
