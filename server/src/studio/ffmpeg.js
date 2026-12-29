import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const INSTALL_HINT = 'Making and editing video needs ffmpeg, installed once: Windows "winget install Gyan.FFmpeg", Mac "brew install ffmpeg", Linux "sudo apt install ffmpeg". Then restart your AI app.';

// Bundled fonts and scripts live in server/assets, whether running from src/ or dist/.
export function asset(name) {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 4; i++, dir = path.dirname(dir)) {
    const found = path.join(dir, 'assets', name);
    if (fs.existsSync(found)) return found;
  }
  throw new Error(`A bundled file is missing: ${name}`);
}

export function exec(command, args, { cwd, timeoutMs = 600_000 } = {}) {
  return new Promise((resolve, reject) => {
    execFile(command, args, { cwd, timeout: timeoutMs, maxBuffer: 32 * 1024 * 1024, windowsHide: true }, (error, stdout, stderr) => {
      if (!error) return resolve({ stdout, stderr });
      if (error.code === 'ENOENT') return reject(Object.assign(new Error(INSTALL_HINT), { missing: true }));
      if (error.killed) return reject(new Error('Rendering took too long and was stopped. Try a shorter video.'));
      reject(new Error(`The video tool failed: ${String(stderr).trim().split('\n').slice(-4).join(' | ').slice(0, 600)}`));
    });
  });
}

export function ffmpegTools(env) {
  const ffmpegPath = env.BB_FFMPEG || 'ffmpeg';
  const ffprobePath = env.BB_FFPROBE || 'ffprobe';
  let ready;

  const ffmpeg = (args, options) => exec(ffmpegPath, ['-hide_banner', '-nostdin', '-y', ...args], options);

  // Runs ffmpeg while feeding it raw frames on its input, waiting whenever it falls behind.
  async function pipe(args, frames, { timeoutMs = 900_000 } = {}) {
    const child = spawn(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr = (stderr + chunk).slice(-4000); });
    const finished = new Promise((resolve, reject) => {
      child.on('error', (error) => reject(error.code === 'ENOENT' ? Object.assign(new Error(INSTALL_HINT), { missing: true }) : error));
      child.on('close', (code, signal) => {
        if (code === 0) return resolve();
        reject(new Error(signal ? 'Rendering took too long and was stopped. Try a shorter video.' : `The video tool failed: ${stderr.trim().split('\n').slice(-4).join(' | ').slice(0, 600)}`));
      });
    });
    finished.catch(() => {});
    child.stdin.on('error', () => {}); // the close handler reports what went wrong
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    try {
      for await (const frame of frames) {
        if (child.exitCode !== null || child.stdin.destroyed) break;
        if (!child.stdin.write(frame)) await Promise.race([once(child.stdin, 'drain'), finished]);
      }
      child.stdin.end();
      await finished;
    } catch (error) {
      child.kill('SIGKILL');
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  async function probe(file) {
    const { stdout } = await exec(ffprobePath, ['-v', 'error', '-protocol_whitelist', 'file', '-print_format', 'json', '-show_streams', '-show_format', file]);
    const data = JSON.parse(stdout);
    const video = data.streams.find((s) => s.codec_type === 'video');
    const turned = Math.abs(Number(video?.side_data_list?.find((d) => d.rotation !== undefined)?.rotation || 0)) % 180 === 90;
    return {
      duration: Number(data.format.duration) || 0,
      hasVideo: Boolean(video),
      hasAudio: data.streams.some((s) => s.codec_type === 'audio'),
      width: turned ? video?.height : video?.width,
      height: turned ? video?.width : video?.height,
    };
  }

  const available = () =>
    (ready ??= Promise.all([exec(ffmpegPath, ['-version']), exec(ffprobePath, ['-version'])]).then(
      () => true,
      () => { ready = undefined; return false; },
    ));

  return { ffmpeg, pipe, probe, available };
}

// Every file handed to ffmpeg may only read from disk, never follow a link out to a network.
export const input = (file, ...options) => [...options, '-protocol_whitelist', 'file,pipe', '-i', file];
