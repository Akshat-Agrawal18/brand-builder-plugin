# Speech to text for automatic captions. Needs: pip install faster-whisper
# The speech model is downloaded once, on first use, and then runs on this computer.
import json
import os
import sys

from faster_whisper import WhisperModel

model = WhisperModel(os.environ.get("BB_WHISPER_MODEL", "base"), device="cpu", compute_type="int8")
segments, info = model.transcribe(sys.argv[1], word_timestamps=True, vad_filter=True)
json.dump(
    {
        "language": info.language,
        "segments": [
            {
                "start": s.start,
                "end": s.end,
                "text": s.text.strip(),
                "words": [{"start": w.start, "end": w.end, "word": w.word.strip()} for w in (s.words or [])],
            }
            for s in segments
        ],
    },
    sys.stdout,
)
