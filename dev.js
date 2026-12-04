const { spawn } = require('child_process');

const isWin = process.platform === 'win32';

const runNpm = (args) =>
  isWin
    ? spawn('cmd.exe', ['/d', '/s', '/c', `npm ${args.join(' ')}`], { stdio: 'inherit' })
    : spawn('npm', args, { stdio: 'inherit' });

const server = runNpm(['--prefix', 'server', 'run', 'dev']);
const client = runNpm(['--prefix', 'client', 'run', 'dev']);

const shutdown = () => {
  server.kill('SIGINT');
  client.kill('SIGINT');
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
