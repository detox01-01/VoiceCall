import { spawn } from 'node:child_process';

const isWindows = process.platform === 'win32';
const npmCmd = isWindows ? 'npm.cmd' : 'npm';

const server = spawn(npmCmd, ['run', 'dev:server'], {
  stdio: 'inherit',
  shell: isWindows,
});

const web = spawn(npmCmd, ['run', 'dev:web'], {
  stdio: 'inherit',
  shell: isWindows,
});

function shutdown() {
  server.kill();
  web.kill();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
server.on('exit', (code) => {
  if (code && code !== 0) {
    web.kill();
    process.exit(code);
  }
});
web.on('exit', (code) => {
  if (code && code !== 0) {
    server.kill();
    process.exit(code);
  }
});
