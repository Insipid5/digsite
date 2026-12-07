import { spawn } from 'node:child_process';

/** Run git and resolve with stdout (string). Rejects on non-zero exit. */
export function git(cwd, args, { maxBuffer = 1024 * 1024 * 1024 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn('git', ['-c', 'core.quotepath=false', '-c', 'protocol.ext.allow=never', ...args], {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' },
    });
    const out = [];
    let size = 0;
    let err = '';
    child.stdout.on('data', (d) => {
      size += d.length;
      if (size > maxBuffer) {
        child.kill();
        reject(new Error(`git ${args[0]}: output too large`));
        return;
      }
      out.push(d);
    });
    child.stderr.on('data', (d) => {
      if (err.length < 4000) err += d;
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve(Buffer.concat(out).toString('utf8'));
      else reject(new Error(`git ${args.join(' ')} failed (${code}): ${err.trim()}`));
    });
  });
}

/** Run async fn over items with a fixed concurrency. Preserves order of results. */
export async function pool(items, concurrency, fn, onProgress) {
  const results = new Array(items.length);
  let next = 0;
  let done = 0;
  async function worker() {
    while (true) {
      const i = next++;
      if (i >= items.length) return;
      results[i] = await fn(items[i], i);
      done++;
      if (onProgress) onProgress(done, items.length);
    }
  }
  const workers = [];
  for (let k = 0; k < Math.max(1, Math.min(concurrency, items.length)); k++) workers.push(worker());
  await Promise.all(workers);
  return results;
}
