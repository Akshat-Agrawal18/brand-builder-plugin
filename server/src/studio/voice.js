// A voiceover read on this computer. Nothing is sent anywhere.
import fs from 'node:fs';
import path from 'node:path';
import { exec, asset } from './ffmpeg.js';

export const VOICE_HINT = 'A voiceover needs a voice on this computer, installed once with "pip install kokoro-onnx" (natural and free; the first use downloads its model, about 350 MB). Or render without "voice".';
export const BASIC_VOICE_NOTE = 'Read by this computer\'s basic voice, which sounds robotic. For a natural one, install once with "pip install kokoro-onnx".';
export const DEFAULT_VOICE = 'am_michael';

// "say" may spell out how a word sounds: [Akshat|Uk-shut] is shown as the first and read as the second.
const SOUNDS_LIKE = /\[([^|\]]+)\|([^\]]+)\]/g;
export const shownText = (say) => say.replace(SOUNDS_LIKE, '$1');
export const spokenText = (say) => say.replace(SOUNDS_LIKE, '$2').replaceAll('*', '');

// Voices that come with the computer, for when the natural one is not installed.
const BASIC = [
  { command: 'pico2wave', ext: 'wav', args: (text, out) => ['-l', 'en-US', '-w', out, ` ${text}`] },
  { command: 'say', ext: 'aiff', args: (text, out) => ['-o', out, ` ${text}`] },
];

export function voiceTools(env, dataDir) {
  const python = () => env.BB_TTS_PYTHON || env.BB_WHISPER_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  const natural = () => Boolean(env.BB_TTS_SCRIPT) || exec(python(), ['-c', 'import kokoro_onnx'], { timeoutMs: 30_000 }).then(() => true, () => false);

  // Reads each text into its own sound file inside dir.
  return async function speak(texts, { voice, speed = 1, dir }) {
    const name = voice === 'auto' || !voice ? DEFAULT_VOICE : voice;
    if (await natural()) {
      const files = texts.map((_, i) => path.join(dir, `voice${i}.wav`));
      const job = path.join(dir, 'speak.json');
      fs.writeFileSync(job, JSON.stringify({ voice: name, speed, models: path.join(dataDir, 'models'), lines: texts.map((text, i) => ({ text, out: files[i] })) }));
      try {
        await exec(python(), [env.BB_TTS_SCRIPT || asset('tools/speak.py'), job], { timeoutMs: 900_000 });
      } catch (error) {
        throw new Error(`The voice did not run (its first use downloads the model, which needs the internet). ${error.message.replace('The video tool failed: ', '').slice(-300)}`);
      }
      return { files };
    }
    for (const basic of BASIC) {
      const files = texts.map((_, i) => path.join(dir, `voice${i}.${basic.ext}`));
      try {
        for (const [i, text] of texts.entries()) await exec(basic.command, basic.args(text, files[i]), { timeoutMs: 60_000 });
        return { files, note: BASIC_VOICE_NOTE };
      } catch (error) {
        if (!error.missing) throw new Error(`The computer's voice failed: ${error.message.replace('The video tool failed: ', '').slice(0, 300)}`);
      }
    }
    throw new Error(VOICE_HINT);
  };
}
