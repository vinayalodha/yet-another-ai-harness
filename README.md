# Yet Another AI Harness

A simple Electron-based coding agent harness written in TypeScript. Pick a project folder for a new chat, give the agent a task, and it explores the workspace, reads and edits files, and runs commands automatically.

The UI is built with [Atom UI](https://atom-ui.com) headless React primitives (`@flowstack-ui/atom`), uses the Atom editor font stack (`DejaVu Sans Mono`, with `Menlo`/`Consolas` fallbacks), and supports dark/light themes that follow the system appearance by default.

## Tech stack

- Electron 45
- TypeScript (main, preload, renderer, Playwright tests)
- Node.js 22.12+
- React 19 + `@flowstack-ui/atom`
- esbuild for main/preload/renderer bundling
- Playwright for end-to-end UI automation

## Install

Requirements: Node.js 22.12+, `git` on your `PATH` for the Git view, and at least one provider (for the default setup, an [OpenRouter API key](https://openrouter.ai/keys)).

Install globally from npm and run `yaah`:

```bash
npm install -g yet-another-ai-harness
yaah
```

Or run without installing:

```bash
npx yet-another-ai-harness
```

### Run from source

```bash
npm install
npm start
```

`npm start` bundles the TypeScript main process, preload, and React renderer, then launches Electron.

1. Open the **Config** view in the left rail (or click **Settings** / the model pill, or press `⌘,` / `Ctrl+,`).
2. Configure a provider, model, and API key, then press **Save**.
3. Click **New chat** (or press `⌘N` / `Ctrl+N`) and choose a project folder — every new chat asks for a workspace folder.
4. Ask the agent to do something.

All tool calls run automatically — file writes, edits, and shell commands do not prompt for approval.

## UI overview

The left icon rail has four views:

- **Chat**
  - Previous chat history with workspace name and relative time; chats can be pinned (pinned chats sort first), renamed inline, or deleted.
  - Streaming Markdown, code blocks, optional reasoning blocks, tool cards, and per-turn usage/cost footer.
  - Auto-growing message composer with a **Stop** button while a turn is running.
  - Sidebar footer: active provider/key status and **Settings**.
- **Git**
  - Changed-files list scoped to the active chat's workspace directory inside its git repository, with branch and status badges, plus a workspace picker for existing chats.
  - Refreshes automatically whenever Git becomes active or the active chat changes, plus manual refresh (`⌘R` / `Ctrl+R`).
  - Line-numbered diff viewer with tracked diffs and synthetic diffs for untracked files.
  - Stage/unstage files, revert changes, commit staged changes, and create branches.
  - Checkpoints captured before write/edit/command tool calls can be listed and restored.
- **Terminal**
  - Persistent shell attached to the active chat's workspace, with a workspace picker for existing chats.
  - Streaming command output, command status/exit codes, `cd`/environment persistence, command history (`↑`/`↓`), Restart, and Clear (`⌘L` / `Ctrl+L`).
  - Shell sessions persist while switching views and are stopped when the app/window closes.
- **Config**
  - Global configuration in the main panel. Workspaces remain chat-scoped and are not stored in the global config.
  - **Settings** tab: provider select, model Atom `Combobox` with full refreshed model list (type-to-filter, keyboard navigation, free-form entry), base URL, and API key.
  - **Theme** — `System` (default), `Light`, or `Dark`.
  - **Show reasoning in output** — controls collapsible reasoning blocks for live and historical turns.
  - **MCP servers** JSON editor with a **GitHub MCP quick setup** token field and **Use GitHub example** preset.
  - **Config file** tab: the complete `config.json` as an editable JSON block with Load/Save, plus the config file path.
  - **Save** applies changes; **Discard** resets unsaved edits.
  - Keyboard shortcuts reference.

### Keyboard shortcuts

| Action | macOS | Windows/Linux |
| --- | --- | --- |
| Open Chat | `⌘1` | `Ctrl+1` |
| Open Git | `⌘2` | `Ctrl+2` |
| Open Terminal | `⌘3` | `Ctrl+3` |
| Open Config | `⌘4` | `Ctrl+4` |
| Open Config (alternate) | `⌘,` | `Ctrl+,` |
| New chat (asks for folder) | `⌘N` | `Ctrl+N` |
| Focus chat composer | `⌘K` | `Ctrl+K` |
| Clear terminal | `⌘L` | `Ctrl+L` |
| Refresh git status | `⌘R` | `Ctrl+R` |
| Command palette | `⌘⇧P` | `Ctrl+Shift+P` |
| Previous / next chat | `⌘⌥↑` / `⌘⌥↓` | `Ctrl+Alt+↑` / `Ctrl+Alt+↓` |

Shortcuts are also shown in rail tooltips and in the Config view.

## Slash commands

Type these directly in the chat composer:

- `/help` — list available commands
- `/new` — start a new chat (prompts for a workspace folder)
- `/mcp` — show configured MCP servers and their tools
- `/mcp refresh` — reconnect configured MCP servers and rediscover tools

Slash commands are handled locally and do not consume model requests.

## Providers

Providers are pluggable. Each definition supplies metadata for the Config form plus a `createClient()` factory returning a client with `chatStream(...)` and `listModels()`. Settings are stored per provider.

| Provider | Default base URL | Default model | API key | Environment fallbacks |
| --- | --- | --- | --- | --- |
| **OpenRouter** | `https://openrouter.ai/api/v1` | `openrouter/auto` | Required | `OPENROUTER_API_KEY`, `OPENROUTER_BASE_URL`, `OPENROUTER_REFERER` |
| **Ollama** | `http://localhost:11434/v1` | `qwen2.5-coder:7b` | Not required | `OLLAMA_API_KEY`, `OLLAMA_BASE_URL` |
| **OpenAI-compatible** | `https://api.openai.com/v1` | `gpt-4.1-mini` | Optional | `OPENAI_API_KEY`, `OPENAI_BASE_URL` |

The Ollama provider talks to a local Ollama server through its OpenAI-compatible `/v1` API. Start Ollama (`ollama serve`), pull a tool-capable model, and refresh the model list in Config. The OpenAI-compatible provider works with OpenAI, LM Studio, and gateways that implement `/chat/completions`.

### Adding a provider

Register a definition in `src/main/service/providers/modelProviderRegistry.ts`:

```ts
{
  id: 'my-provider',
  label: 'My Provider',
  description: 'Short description for the configuration form.',
  requiresApiKey: true,
  apiKeyUrl: 'https://example.com/keys',
  apiKeyPlaceholder: 'sk-…',
  defaultBaseUrl: 'https://api.example.com/v1',
  defaultModel: 'my-model',
  baseUrlEditable: true,
  envApiKey: 'MY_PROVIDER_API_KEY',
  envBaseUrl: 'MY_PROVIDER_BASE_URL',
  createClient({ apiKey, baseUrl }) {
    return new MyProviderClient({ apiKey, baseUrl });
  },
}
```

A client only needs:

- `chatStream({ model, messages, tools, signal, onDelta, onReasoningDelta })` returning `{ content, reasoning, toolCalls, finishReason, usage, model }`;
- `listModels()` returning `[{ id, name }]`.

`OpenAiCompatibleModelClient` can be reused for most chat-completions APIs. It handles SSE streaming, fragmented tool calls, usage, and reasoning fields (`reasoning`, `reasoning_content`, `reasoning_details[].text`).

## MCP integration

Yet Another AI Harness can connect to stdio-based [Model Context Protocol](https://modelcontextprotocol.io) servers. Add them to `mcpServers` in `config.json`, edit the JSON in **Config → Settings → MCP servers**, or use the **GitHub MCP quick setup** field / **Use GitHub example** preset. The complete config file can also be edited as raw JSON in **Config → Config file**.

```json
{
  "mcpServers": {
    "filesystem": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem", "/path/to/workspace"]
    },
    "my-server": {
      "command": "node",
      "args": ["/path/to/mcp-server.js"],
      "env": { "API_KEY": "…" }
    }
  }
}
```

Connected server tools are discovered automatically and exposed to the agent with `mcp__<server>__<tool>` names. Tool calls are executed over JSON-RPC through the server process and their text/resource results are returned to the model. MCP servers are started lazily before an agent step and stopped when the app closes.

## Built-in tools

All tools run automatically without approval prompts.

| Tool | What it does |
| --- | --- |
| `list_files` | Lists workspace files/directories, skipping `node_modules`, `.git`, build output, etc. |
| `read_file` | Reads a UTF-8 file with line numbers (paginated, default 400 lines). |
| `search_files` | Regex or literal search across workspace text files. |
| `write_file` | Creates or overwrites a file, creating parent directories as needed. |
| `edit_file` | Exact-text replacement; requires a unique match unless `replace_all` is set. |
| `run_command` | Runs a non-interactive shell command in the workspace root with timeout and output limits. |

## Architecture

```
src/
  main/
    main.ts                              Electron entry: window, menu, lifecycle, icons
    ipc/
      registerApplicationIpcHandlers.ts  Settings, models, chats, git, terminal, agent IPC
    service/
      codingAgentSession.ts              Agent loop: streaming, tools, history commit/rollback
      chatHistoryStore.ts                Persistent chats (chats.json, pin/rename, active chat, workspace)
      providerSettingsStore.ts           Provider settings, theme/reasoning flags, keys
      gitRepositoryService.ts            git status parsing and diff generation
      codingToolExecutor.ts              Tool schemas, workspace sandbox, file/command tools
      terminalSessionManager.ts          Persistent shell session + command markers
      providers/
        modelProviderRegistry.ts         Registry + OpenRouter, Ollama, OpenAI-compatible
        openAiCompatibleModelClient.ts   Chat-completions transport, tools, reasoning, usage
        openRouterModelClient.ts         OpenRouter client
        serverSentEventStreamReader.ts   SSE parser
  preload/
    preload.ts                           contextBridge API
  renderer/
    index.html                           Renderer template
    main.tsx                             React bootstrap
    styles.css                           Dark/light theme + Atom primitive styling
    global.d.ts                          CSS/font/window bridge declarations
    fonts/                               Bundled DejaVu Sans Mono (Atom editor font)
    web/
      CodingHarnessApp.tsx               App shell, view switching, global shortcuts
      hooks/
        useAgentRunner.ts                Agent events, live turn state, send/stop
        useGitRepositoryData.ts          Git status/diff loading and refresh
        useModelProviderSettingsForm.ts  Config form state and save/remove/discard
        useTerminalSession.ts            Terminal attach/run/clear/restart and events
        useThemePreference.ts            System/light/dark theme application
        useToast.ts                      Toast state and auto-dismiss
      components/
        ChatWorkspaceView.tsx            Composes chat sidebar, top bar, transcript, composer
        ChatHistorySidebar.tsx           Brand, new chat, history list, settings footer
        ChatTopBar.tsx                   Active chat title, workspace, provider/model, status
        ChatTranscript.tsx               Turns, assistant blocks, footer rendering
        ChatComposer.tsx                 Message textarea and Send/Stop controls
        ChatEmptyState.tsx               No-chat and empty-chat onboarding
        DeleteChatDialog.tsx             AlertDialog for chat deletion
        ReasoningBlock.tsx               Collapsible reasoning output
        ToolCallCard.tsx                 Collapsible tool call card
        MarkdownContent.tsx              Markdown component wrapper
        GitChangesView.tsx               Git view composition
        GitSidebar.tsx                   Branch, changed files, refresh control
        GitMainPanel.tsx                 Diff window and repository states
        TerminalView.tsx                 Terminal sidebar, output, composer, history
        ConfigurationView.tsx            Main-panel global config form and shortcuts reference
        ProviderConnectionFields.tsx     Provider, base URL, Atom Combobox model fields
        ApiKeyField.tsx                  API key input and status
        AppearanceSettingsSection.tsx    Theme and reasoning preferences
        SettingsSelect.tsx               Shared Atom Select wrapper
        Icons.tsx                        Inline SVG icons
      utils/
        formattingUtils.ts               Formatting helpers
        markdownRenderer.ts              Escaped Markdown -> HTML
        chatTranscriptUtils.ts           Canonical messages <-> UI turns; live reducer
        unifiedDiffParser.ts             Unified diff parser
        shortcutUtils.ts                 Platform-aware shortcut labels
e2e/
  app.spec.ts                            Playwright end-to-end app workflow
playwright.config.ts                     Playwright configuration
build/                                   App icon sources and generated PNG/ICNS files
scripts/
  build-electron.js                      esbuild bundle for main + preload -> dist/
  build-renderer.js                      esbuild renderer bundle -> dist/renderer
  build-app-icons.js                     Rasterizes build/icon.svg with Electron canvas
```

Backend code is grouped as services under `src/main/service/`; IPC wiring lives under `src/main/ipc/`; renderer code lives under `src/renderer/web/` with components, hooks, and utilities separated.

### How a turn runs

1. Renderer creates a live turn and invokes `agent:send` with `{ chatId, runId, text }`.
2. Main resolves the active provider runtime, loads the chat workspace/messages, and calls the provider client with tool definitions.
3. Streamed content deltas, reasoning deltas, step usage, and tool events go to the renderer over one ordered event channel (`agent:event`).
4. The agent executes requested tools automatically, appends `role: "tool"` messages, and loops until the model produces a final answer.
5. Only successful turns are committed to `chats.json` with derived title, footer metadata, and reasoning text. Failed or cancelled turns leave history untouched.
6. Main sends an ordered `turn_complete` event; the renderer refreshes the canonical transcript from the chat store.
7. Stop aborts the provider request and kills command process groups.

## Data & configuration

App data lives in Electron's app data folder for **Yet Another AI Harness** (for example `~/Library/Application Support/Yet Another AI Harness/` on macOS, `%APPDATA%\Yet Another AI Harness\` on Windows, or `~/.config/Yet Another AI Harness/` on Linux):

- `config.json` — active provider, `theme`, `showReasoning`, and per-provider `{ apiKey, model, baseUrl }`.
- `chats.json` — chat list, active chat, per-chat workspace, and canonical message history (including footer/reasoning metadata).

Legacy single-provider configs (`{ model, workspace, apiKey }`) migrate into the provider map; an old workspace becomes an initial chat if it still exists.

API keys use Electron `safeStorage` (OS keychain) when available; otherwise they are stored as plain text in the user-only config file and the Config view says so. Environment keys are fallbacks when no saved key exists.

Environment variables:

| Variable | Purpose |
| --- | --- |
| `OPENROUTER_API_KEY` | Fallback key for OpenRouter. |
| `OPENROUTER_BASE_URL` | Override OpenRouter API base URL. |
| `OPENROUTER_REFERER` | Optional `HTTP-Referer` header value. |
| `OLLAMA_API_KEY` | Optional fallback key for Ollama. |
| `OLLAMA_BASE_URL` | Fallback base URL for Ollama. |
| `OPENAI_API_KEY` | Fallback key for OpenAI-compatible provider. |
| `OPENAI_BASE_URL` | Fallback base URL for OpenAI-compatible provider. |
| `YAAH_USER_DATA_DIR` | Custom config/data directory (portable setups and tests). |

## Development

```bash
npm run build        # build main/preload (esbuild) + renderer (esbuild)
npm start            # build + launch Electron
npm run typecheck    # TypeScript checks for src + e2e
npm test             # build + Playwright end-to-end automation
npm run test:e2e     # alias for Playwright end-to-end automation
npm run check        # typecheck + syntax checks + full build
npm run build:icons  # regenerate build/icon.png, PNG sizes, icon.icns from icon.svg
```

Per the project standards there are no unit tests. Verification is done through Playwright end-to-end automation in `e2e/app.spec.ts`, which launches the real Electron app with a temporary config/workspace, a local fake OpenRouter server, and a temporary git repository. It drives the app as an end user and covers:

- initial layout, seeded chat, provider/key status, and navigation rail
- automatic tool execution, streaming, usage/cost footer, and chat titles
- stopping mid-stream and recovery
- upstream error display and rollback
- reasoning output and the show-reasoning config flag
- new-chat folder flow (Electron dialog stubbed), history isolation, switching, and deletion
- main-panel Config form, full model dropdown after refresh, Ollama/OpenAI-compatible forms, raw Config file tab, and discard
- Light/System theme switching
- Terminal attach, command execution, `pwd`, clear, and persistence
- Git changed files, tracked diff, untracked synthetic diff, staging/commits/branches, workspace scoping and refresh
- checkpoint restore and command palette actions
- keyboard shortcuts for views, new chat, composer focus, clear, refresh, and chat cycling
- voice input, slash commands, prompt guard, and chat pin/rename

Playwright needs a desktop session (on headless Linux use `xvfb-run`). Electron's own Chromium is used, so no browser downloads are required.

Quick hidden-window load check:

```bash
YAAH_SMOKE_TEST=1 npm start
```

Set `YAAH_SMOKE_SCREENSHOT=/tmp/yaah.png` to capture a screenshot.

## Security notes

- Renderer runs with `contextIsolation: true`, `sandbox: true`, and `nodeIntegration: false`, plus a strict CSP. Markdown and tool output are HTML-escaped.
- File tools resolve real paths inside the chat's workspace; `..`, outside absolute paths, and escaping symlinks are rejected. Git diff paths are also checked against the repository root.
- **All tool actions run automatically, including shell commands.** Commands have the same permissions as your user account. Review prompts and work in trusted folders.
- External links open in the system browser; in-app navigation is blocked.
- Saved provider keys are only used by the main process and are never returned by `settings:get` (only a last-4 hint and storage source).
- Prompt input is checked by a safety filter (`src/main/service/promptGuard.ts`) that blocks high-confidence abuse patterns: destructive root/home deletions, disk wipes, fork bombs, permission stripping on `/`, prompt-injection/system-prompt extraction attempts, jailbreak instructions, malware/credential-theft requests, secret exfiltration, control-character abuse, and repeated-character spam. Blocked prompts never reach the provider.
- Tool output is redacted for common secrets before being sent back to the model.
- Provider API keys are encrypted with Electron `safeStorage` when available; MCP server environment variables in `config.json` are not encrypted, so avoid sharing your config file.

## Limitations

- The selected model must support tool calling. `openrouter/auto` is a convenient default; for Ollama use a pulled tool-capable model.
- Reasoning is shown only when a provider streams recognizable reasoning fields. Stored reasoning is capped at 50,000 characters per turn.
- Chat history persists locally; there is no cloud sync or export/import UI.
- Long conversations keep the recent 240 messages and compact older context into a summary when approaching the model context budget.
- The Git view supports staging, reverting, committing, branching, and checkpoint restore; untracked files use synthetic new-file diffs and large/binary files show a notice.
- The Ollama provider uses streaming `/v1/chat/completions` without `stream_options`; usage totals appear only if the server sends usage data. The OpenAI-compatible provider sends `stream_options: { include_usage: true }`.
- The terminal is a pipe-based persistent shell (not a full PTY), so interactive full-screen programs that require a TTY are not supported; Restart starts a fresh shell and cancels a running command.
- Native installers are not yet provided; install from npm (`yaah`) or run from source with `npm start`.
