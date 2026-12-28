// Asks Claude through the Claude Code CLI already signed in on this machine.
// Used by the local server and by the accuracy check; the published page uses
// the artifact runtime instead.
import { spawn } from 'node:child_process';

export function ask({ prompt, images = [], effort = 'low', model = 'sonnet', onText = () => {}, signal }) {
  return new Promise((resolve, reject) => {
    const args = [
      '-p', '--model', model, '--effort', effort, '--tools', '', '--no-session-persistence',
      '--input-format', 'stream-json', '--output-format', 'stream-json', '--include-partial-messages', '--verbose',
      '--system-prompt', 'You answer inside a web page. Follow the instructions in the message exactly.',
    ];
    const child = spawn('claude', args, { stdio: ['pipe', 'pipe', 'pipe'], signal });
    let text = '';
    let buf = '';
    let err = '';
    child.stderr.on('data', (d) => (err += d));
    child.stdout.on('data', (d) => {
      buf += d;
      const lines = buf.split('\n');
      buf = lines.pop();
      for (const line of lines) {
        if (!line.trim()) continue;
        const msg = JSON.parse(line);
        const delta = msg.type === 'stream_event' && msg.event?.delta;
        if (delta?.type === 'text_delta') {
          text += delta.text;
          onText(text);
        }
        if (msg.type === 'result' && msg.is_error) err += msg.result;
      }
    });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 && text ? resolve(text) : reject(new Error(err || `claude exited with ${code}`))));
    const content = images.map((data) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } }));
    content.push({ type: 'text', text: prompt });
    child.stdin.end(`${JSON.stringify({ type: 'user', message: { role: 'user', content } })}\n`);
  });
}
