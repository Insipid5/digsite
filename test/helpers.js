import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

// An empty global git config (os.devNull does not work as a config path on Windows).
const EMPTY_CONFIG = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'digsite-cfg-')), 'gitconfig');
fs.writeFileSync(EMPTY_CONFIG, '');

/**
 * Build a small repo with commits in 2019, 2021 and 2023.
 * Returns the repo path. Steps: [{ date, files: {path: content|null}, msg, author }]
 */
export function makeRepo(steps) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'digsite-test-'));
  const run = (args, env = {}) =>
    execFileSync('git', args, { cwd: dir, env: { ...process.env, GIT_CONFIG_GLOBAL: EMPTY_CONFIG, GIT_CONFIG_NOSYSTEM: '1', ...env }, stdio: ['ignore', 'pipe', 'pipe'] }).toString();
  run(['init', '-q', '-b', 'main']);
  for (const s of steps) {
    for (const [p, content] of Object.entries(s.files)) {
      const abs = path.join(dir, p);
      if (content === null) {
        run(['rm', '-q', p]);
      } else {
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, content);
        run(['add', p]);
      }
    }
    const author = s.author || 'Ada';
    run(['commit', '-q', '--allow-empty', '-m', s.msg || 'step'], {
      GIT_AUTHOR_NAME: author,
      GIT_AUTHOR_EMAIL: `${author.toLowerCase()}@example.com`,
      GIT_COMMITTER_NAME: author,
      GIT_COMMITTER_EMAIL: `${author.toLowerCase()}@example.com`,
      GIT_AUTHOR_DATE: s.date,
      GIT_COMMITTER_DATE: s.date,
    });
  }
  return dir;
}

export const lines = (prefix, n) => Array.from({ length: n }, (_, i) => `${prefix} line ${i + 1}`).join('\n') + '\n';

export function sampleRepo() {
  return makeRepo([
    { date: '2019-03-01T10:00:00Z', msg: 'Initial commit', author: 'Ada', files: { 'src/a.js': lines('alpha', 10), 'README.md': '# demo\n\nhello world\n', 'old/legacy.py': lines('legacy', 5) } },
    { date: '2021-06-01T10:00:00Z', msg: 'Add b and grow a', author: 'Grace', files: { 'src/b.js': lines('beta', 20), 'src/a.js': lines('alpha', 10) + lines('gamma', 5), 'package-lock.json': lines('lock', 300), 'img.bin': Buffer.from([0, 1, 2, 3, 0, 255]) } },
    { date: '2023-09-01T10:00:00Z', msg: 'Remove legacy code', author: 'Linus', files: { 'old/legacy.py': null, 'src/c.ts': lines('gamma', 7) } },
  ]);
}
