import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// Small single-server store: one JSON file, written atomically under a lock file so two
// local processes (two AI app windows) cannot overwrite each other or publish twice.
// Platform tokens are sealed with AES-256-GCM before they touch disk.
const EMPTY = () => ({ users: {}, identities: {}, posts: {}, media: {}, clients: {}, codes: {}, tokens: {}, sessions: {}, flows: {} });

export const randomId = (bytes = 16) => crypto.randomBytes(bytes).toString('base64url');
export const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

export function openStore(config) {
  fs.mkdirSync(config.dataDir, { recursive: true, mode: 0o700 });
  const file = path.join(config.dataDir, 'db.json');
  const lock = `${file}.lock`;
  const key = encryptionKey(config);

  const read = () => {
    try {
      return { ...EMPTY(), ...JSON.parse(fs.readFileSync(file, 'utf8')) };
    } catch (error) {
      if (error.code === 'ENOENT') return EMPTY();
      throw error;
    }
  };

  function update(change) {
    const release = acquire(lock);
    try {
      const db = read();
      const result = change(db);
      const tmp = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(db), { mode: 0o600 });
      fs.renameSync(tmp, file);
      return result;
    } finally {
      release();
    }
  }

  return {
    read,
    update,
    seal(value) {
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
      const data = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
      return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
    },
    open(sealed) {
      const raw = Buffer.from(sealed, 'base64');
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12));
      decipher.setAuthTag(raw.subarray(12, 28));
      return JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8'));
    },
    user(db, userId) {
      db.users[userId] ??= { id: userId, createdAt: Date.now(), profile: null, settings: { autopilot: false, paused: false, madeForKids: null }, accounts: {} };
      return db.users[userId];
    },
  };
}

function encryptionKey(config) {
  if (config.env.BB_ENCRYPTION_KEY) return crypto.createHash('sha256').update(config.env.BB_ENCRYPTION_KEY).digest();
  const file = path.join(config.dataDir, 'secret.key');
  try {
    fs.writeFileSync(file, crypto.randomBytes(32), { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  return fs.readFileSync(file);
}

function acquire(lock) {
  const deadline = Date.now() + 5000;
  for (;;) {
    try {
      fs.closeSync(fs.openSync(lock, 'wx'));
      return () => fs.rmSync(lock, { force: true });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      try {
        if (Date.now() - fs.statSync(lock).mtimeMs > 10_000) fs.rmSync(lock, { force: true });
      } catch { /* released meanwhile */ }
      if (Date.now() > deadline) throw new Error('Could not lock the data file. Is another copy stuck?');
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
  }
}
