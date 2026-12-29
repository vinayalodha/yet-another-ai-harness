'use strict';

const http = require('node:http');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, execFile } = require('node:child_process');
const { _electron: electron } = require('playwright');
const electronExecutable = require('electron');
const ffmpeg = require('ffmpeg-static');

const projectRoot = path.resolve(__dirname, '..');
const demoDir = path.join(projectRoot, 'demo');
const framesDir = path.join(demoDir, 'frames');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function git(cwd, args) {
  execFileSync('git', args, { cwd, stdio: 'ignore' });
}

function send(res, event) {
  res.write(`data: ${JSON.stringify(event)}\n\n`);
}

const PRICING_COMPONENT = `export default function PricingCard({ plan, price, features, highlighted = false }) {
  return (
    <article className={highlighted ? 'pricing-card highlighted' : 'pricing-card'}>
      <header>
        <h3>{plan}</h3>
        <p className="price">\${price}<span>/month</span></p>
      </header>
      <ul>
        {features.map((feature) => (
          <li key={feature}>{feature}</li>
        ))}
      </ul>
      <button type="button">{highlighted ? 'Start free trial' : 'Choose plan'}</button>
    </article>
  );
}
`;

function createFakeServer() {
  const server = http.createServer(async (req, res) => {
    if (req.url === '/api/v1/models') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ data: [{ id: 'fake/model-1', name: 'Fake Model 1' }] }));
      return;
    }
    if (req.url !== '/api/v1/chat/completions') {
      res.writeHead(404);
      res.end();
      return;
    }
    let body = '';
    for await (const chunk of req) body += chunk;
    const parsed = JSON.parse(body);
    const messages = parsed.messages;
    const hasTool = messages.some((message) => message.role === 'tool');
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
    send(res, { id: 'gen-1', model: 'fake/model-1', choices: [{ delta: { reasoning: hasTool ? 'The component is ready, so I will summarize the change clearly.' : 'I will create a reusable pricing card component, then summarize the change.' } }] });
    if (!hasTool) {
      send(res, { choices: [{ delta: { content: "I'll add the pricing card component and verify the workspace." } }] });
      const args = JSON.stringify({ path: 'src/PricingCard.jsx', content: PRICING_COMPONENT });
      send(res, {
        choices: [
          {
            delta: {
              tool_calls: [
                { index: 0, id: 'call_demo_1', type: 'function', function: { name: 'write_file', arguments: args.slice(0, 40) } },
              ],
            },
          },
        ],
      });
      send(res, {
        choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: args.slice(40) } }] }, finish_reason: 'tool_calls' }],
        usage: { prompt_tokens: 420, completion_tokens: 180, total_tokens: 600, cost: 0.0018 },
      });
    } else {
      send(res, { choices: [{ delta: { content: 'The component is written. ' } }] });
      const finalText = 'Added `src/PricingCard.jsx` with a reusable pricing card.\n\n- Three plan tiers with a highlighted recommended plan\n- Token-based styling and accessible buttons\n- Ready to import from `src/App.jsx`\n\nNext step: wire it into the app and run the test suite.';
      send(res, { choices: [{ delta: { content: finalText }, finish_reason: 'stop' }], usage: { prompt_tokens: 460, completion_tokens: 90, total_tokens: 550, cost: 0.0016 } });
    }
    res.write('data: [DONE]\n\n');
    res.end();
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function encodeVideo(framePaths) {
  const outputs = [];
  for (let index = 0; index < framePaths.length; index += 1) {
    outputs.push('-loop', '1', '-t', '2.8', '-i', framePaths[index]);
  }
  const filters = [];
  for (let index = 0; index < framePaths.length; index += 1) {
    filters.push(`[${index}:v]scale=1280:814:force_original_aspect_ratio=decrease,pad=1280:814:(ow-iw)/2:(oh-ih)/2:color=0x0b0d12,setsar=1,fps=30[v${index}]`);
  }
  let current = 'v0';
  for (let index = 1; index < framePaths.length; index += 1) {
    const offset = (2.4 * index).toFixed(1);
    filters.push(`[${current}][v${index}]xfade=transition=fade:duration=0.5:offset=${offset}[x${index}]`);
    current = `x${index}`;
  }
  const outputPath = path.join(demoDir, 'demo.mp4');
  const args = ['-y', ...outputs, '-filter_complex', filters.join(';'), '-map', `[${current}]`, '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', outputPath];
  await new Promise((resolve, reject) => {
    execFile(ffmpeg, args, { maxBuffer: 1024 * 1024 * 20 }, (error, stdout, stderr) => {
      if (error) reject(new Error(stderr || error.message));
      else resolve();
    });
  });
  return outputPath;
}

async function main() {
  await fs.rm(framesDir, { recursive: true, force: true });
  await fs.mkdir(framesDir, { recursive: true });
  await fs.mkdir(path.join(projectRoot, '..', '..', 'tmp'), { recursive: true }).catch(() => {});
  const workspaceDir = await fs.mkdtemp(path.join(os.tmpdir(), 'yaah-demo-ws-'));
  const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'yaah-demo-user-'));
  await fs.mkdir(path.join(workspaceDir, 'src'), { recursive: true });
  await fs.writeFile(path.join(workspaceDir, 'src', 'App.jsx'), "import './styles.css';\n\nexport default function App() {\n  return <main>Dashboard</main>;\n}\n");
  await fs.writeFile(path.join(workspaceDir, 'package.json'), JSON.stringify({ name: 'demo-app', private: true }, null, 2));
  git(workspaceDir, ['init', '-q']);
  git(workspaceDir, ['config', 'user.email', 'demo@example.com']);
  git(workspaceDir, ['config', 'user.name', 'Demo']);
  git(workspaceDir, ['add', '.']);
  git(workspaceDir, ['commit', '-q', '-m', 'Initial commit']);
  await fs.writeFile(path.join(workspaceDir, 'src', 'App.jsx'), "import './styles.css';\nimport PricingCard from './PricingCard';\n\nexport default function App() {\n  return <main><PricingCard /></main>;\n}\n");

  const now = new Date().toISOString();
  const chatId = 'demo-chat';
  await fs.writeFile(path.join(userDataDir, 'config.json'), JSON.stringify({
    provider: 'openrouter',
    theme: 'dark',
    showReasoning: true,
    providers: {
      openrouter: { apiKey: { scheme: 'plain', value: 'sk-or-demo-key' }, model: 'fake/model-1', baseUrl: 'https://openrouter.ai/api/v1' },
      'openai-compatible': { apiKey: null, model: 'gpt-4.1-mini', baseUrl: 'https://api.openai.com/v1' },
    },
  }, null, 2));
  await fs.writeFile(path.join(userDataDir, 'chats.json'), JSON.stringify({
    version: 1,
    activeChatId: chatId,
    chats: [{ id: chatId, title: 'Build pricing card', workspace: await fs.realpath(workspaceDir), createdAt: now, updatedAt: now, pinned: true, messages: [] }],
  }, null, 2));

  const server = await createFakeServer();
  const apiPort = server.address().port;
  let app;
  try {
    app = await electron.launch({
      executablePath: electronExecutable,
      args: ['.'],
      cwd: projectRoot,
      env: { ...process.env, YAAH_USER_DATA_DIR: userDataDir, YAAH_HIDE_WINDOW: '1', OPENROUTER_BASE_URL: `http://127.0.0.1:${apiPort}/api/v1` },
    });
    const page = await app.firstWindow();
    await page.setViewportSize({ width: 1320, height: 840 }).catch(() => {});
    await page.waitForSelector('.composer-textarea');
    await page.locator('.composer-textarea').fill('Build a pricing card component in src/PricingCard.jsx and explain the change.');
    await page.locator('.send-btn').click();
    await page.waitForSelector('.tool-card[data-tool-state="done"]');
    await page.waitForFunction(() => !document.querySelector('.stop-btn') && !document.querySelector('.run-status'));
    await page.locator('.reasoning-toggle').click();
    await sleep(400);
    await page.screenshot({ path: path.join(framesDir, '01-chat.png') });

    await page.locator('.rail-btn[aria-label="Git"]').click();
    await page.waitForSelector('.git-file-item');
    await page.getByTitle('src/PricingCard.jsx', { exact: true }).click();
    await page.waitForSelector('.diff-view');
    await sleep(400);
    await page.screenshot({ path: path.join(framesDir, '02-git.png') });

    await page.locator('.rail-btn[aria-label="Terminal"]').click();
    const terminalInput = page.locator('.terminal-input');
    await terminalInput.waitFor();
    await page.waitForFunction(() => { const el = document.querySelector('.terminal-input'); return el && !el.disabled; });
    await terminalInput.fill('echo "All checks passed" && pwd');
    await terminalInput.press('Enter');
    await page.waitForFunction(() => document.querySelectorAll('.terminal-output-text').length > 0 && !document.querySelector('.terminal-input').disabled);
    await sleep(400);
    await page.screenshot({ path: path.join(framesDir, '03-terminal.png') });

    await page.locator('.rail-btn[aria-label="Config"]').click();
    await page.waitForSelector('[data-testid="config-view"]');
    await sleep(400);
    await page.screenshot({ path: path.join(framesDir, '04-config.png') });

    const primary = process.platform === 'darwin' ? 'Meta' : 'Control';
    await page.keyboard.press(`${primary}+Shift+P`);
    await page.waitForSelector('.command-palette-card');
    await page.locator('.palette-input').fill('Git');
    await sleep(300);
    await page.screenshot({ path: path.join(framesDir, '05-palette.png') });
  } finally {
    if (app) await app.close().catch(() => {});
    server.close();
    await fs.rm(workspaceDir, { recursive: true, force: true }).catch(() => {});
    await fs.rm(userDataDir, { recursive: true, force: true }).catch(() => {});
  }

  const framePaths = ['01-chat.png', '02-git.png', '03-terminal.png', '04-config.png', '05-palette.png'].map((name) => path.join(framesDir, name));
  const videoPath = await encodeVideo(framePaths);
  await fs.copyFile(framePaths[0], path.join(demoDir, 'poster.png'));
  console.log(`Demo video: ${videoPath}`);
}

main().catch((err) => {
  console.error('Demo recording failed:', err);
  process.exit(1);
});
