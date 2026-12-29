#!/usr/bin/env node
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

function socketPath() {
  if (process.env.RIGHTU_SOCKET) return process.env.RIGHTU_SOCKET;
  if (process.platform === 'win32') return `\\\\.\\pipe\\rightu-${process.env.USERNAME || process.env.USER || 'user'}`;
  if (process.platform === 'darwin') {
    // The same fixed private folder the app uses, so the two agree whatever TMPDIR says.
    const socket = path.join(process.env.HOME || os.homedir(), 'Library', 'Application Support', 'Rightu', 'rightu.sock');
    // macOS limits a socket name to 103 bytes, so a very long home falls back to a short one.
    if (Buffer.byteLength(socket) <= 103) return socket;
    return path.join(os.tmpdir(), `rightu-${typeof process.getuid === 'function' ? process.getuid() : 'user'}.sock`);
  }
  if (process.env.XDG_RUNTIME_DIR) return path.join(process.env.XDG_RUNTIME_DIR, 'rightu.sock');
  return path.join(os.tmpdir(), `rightu-${typeof process.getuid === 'function' ? process.getuid() : 'user'}.sock`);
}

const usage = `Usage: rightu <command>
  talk start|stop|toggle|cancel
  say <text>
  mic on|off|toggle
  status | models | mute | unmute | quit | help`;
const [group, ...args] = process.argv.slice(2);
if (group === 'help' || !group) { console.log(usage); process.exit(0); }
let line;
if (group === 'talk' && ['down', 'up', 'start', 'stop', 'toggle', 'cancel'].includes(args[0])) line = `talk ${args[0]}`;
else if (group === 'mic' && ['on', 'off', 'toggle'].includes(args[0])) line = `mic ${args[0]}`;
else if (group === 'say' && args.length) line = `say ${args.join(' ')}`;
else if (['status', 'models', 'mute', 'unmute', 'quit'].includes(group) && !args.length) line = group;
else { console.error(usage); process.exit(2); }

const client = net.createConnection(socketPath());
client.setEncoding('utf8');
let buffer = '';
let complete = false;
const finish = (error, text = '') => {
  if (complete) return;
  complete = true;
  client.destroy();
  if (error) { console.error(error); process.exitCode = 1; }
  else if (text) console.log(text);
};
client.once('error', () => finish('Rightu is not running.'));
client.once('connect', () => client.write(`${line}\n`));
client.on('data', chunk => {
  buffer += chunk;
  if (Buffer.byteLength(buffer) > 200_000) { finish('Invalid response from Rightu.'); return; }
  const end = buffer.indexOf('\n');
  if (end < 0) return;
  try {
    const reply = JSON.parse(buffer.slice(0, end));
    finish(reply.ok ? null : reply.text, reply.text);
  } catch { finish('Invalid response from Rightu.'); }
});
