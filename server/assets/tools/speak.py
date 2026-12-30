# Reads lines aloud with the open Kokoro voice model, on this computer.
# The model is downloaded once, from the voice library's own release page.
import json
import os
import sys
import urllib.request
import wave

import numpy as np
from kokoro_onnx import Kokoro

RELEASE = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.1/"


def model(folder, name):
    path = os.path.join(folder, name)
    if not os.path.exists(path):
        os.makedirs(folder, exist_ok=True)
        # A half-finished download keeps another name, so it is never mistaken for the model.
        urllib.request.urlretrieve(RELEASE + name, path + ".part")
        os.replace(path + ".part", path)
    return path


with open(sys.argv[1], encoding="utf-8") as handle:
    job = json.load(handle)
kokoro = Kokoro(model(job["models"], "kokoro-v1.0.onnx"), model(job["models"], "voices-v1.0.bin"))
lang = "en-gb" if job["voice"].startswith("b") else "en-us"
for line in job["lines"]:
    samples, rate = kokoro.create(line["text"], voice=job["voice"], speed=job["speed"], lang=lang)
    with wave.open(line["out"], "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(rate)
        out.writeframes((np.clip(samples, -1, 1) * 32767).astype("<i2").tobytes())
