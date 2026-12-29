const { spawn } = require('node:child_process');
const crypto = require('node:crypto');

function sanitizeName(value: any): string {
  return String(value || '').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 40) || 'tool';
}

class McpServerConnection {
  child: any;
  name: string;
  config: any;
  nextId = 1;
  pending = new Map<string, any>();
  buffer = '';
  tools: any[] = [];
  toolMap = new Map<string, any>();
  ready: Promise<void> | null = null;
  connected = false;
  error = '';

  constructor(name: string, config: any) {
    this.name = name;
    this.config = config;
  }

  start(): Promise<void> {
    if (this.ready) return this.ready;
    this.ready = this._connect().catch((err) => {
      this.error = err.message || String(err);
      this.connected = false;
      this.ready = null;
      throw err;
    });
    return this.ready;
  }

  async _connect(): Promise<void> {
    if (!this.config || typeof this.config.command !== 'string' || !this.config.command.trim()) {
      throw new Error('MCP server needs a command.');
    }
    const child = spawn(this.config.command, Array.isArray(this.config.args) ? this.config.args : [], {
      cwd: this.config.cwd || undefined,
      env: { ...process.env, ...(this.config.env || {}) },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.child = child;
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => this._onData(chunk));
    child.stderr.on('data', () => {});
    child.on('error', (err: any) => this._onExit(err.message));
    child.on('exit', () => this._onExit('MCP server exited'));
    await this._request('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'Yet Another AI Harness', version: '0.1.0' },
    });
    this._notify('notifications/initialized', {});
    const result = await this._request('tools/list', {});
    this.tools = Array.isArray(result && result.tools) ? result.tools : [];
    this.toolMap = new Map();
    for (const tool of this.tools) {
      const exposedName = `mcp__${sanitizeName(this.name)}__${sanitizeName(tool.name)}`;
      this.toolMap.set(exposedName, { serverName: this.name, toolName: tool.name });
    }
    this.connected = true;
    this.error = '';
  }

  _onExit(message: string) {
    this.connected = false;
    if (!this.error) this.error = message;
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(new Error(message));
    }
    this.pending.clear();
    this.child = null;
  }

  _onData(chunk: string) {
    this.buffer += chunk;
    let index;
    while ((index = this.buffer.indexOf('\n')) !== -1) {
      const line = this.buffer.slice(0, index).trim();
      this.buffer = this.buffer.slice(index + 1);
      if (!line) continue;
      try {
        const message = JSON.parse(line);
        if (message.id !== undefined && this.pending.has(String(message.id))) {
          const pending = this.pending.get(String(message.id));
          this.pending.delete(String(message.id));
          clearTimeout(pending.timer);
          if (message.error) pending.reject(new Error(message.error.message || 'MCP request failed.'));
          else pending.resolve(message.result);
        }
      } catch {}
    }
  }

  _write(payload: any) {
    if (!this.child || !this.child.stdin.writable) throw new Error('MCP server is not running.');
    this.child.stdin.write(`${JSON.stringify(payload)}\n`);
  }

  _notify(method: string, params: any) {
    this._write({ jsonrpc: '2.0', method, params });
  }

  _request(method: string, params: any, timeoutMs = 20_000): Promise<any> {
    const id = String(this.nextId++);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`MCP request timed out: ${method}`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this._write({ jsonrpc: '2.0', id, method, params });
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(err);
      }
    });
  }

  definitions(): any[] {
    return this.tools.map((tool: any) => {
      const exposedName = `mcp__${sanitizeName(this.name)}__${sanitizeName(tool.name)}`;
      const schema = tool.inputSchema && typeof tool.inputSchema === 'object'
        ? tool.inputSchema
        : { type: 'object', properties: {} };
      return {
        type: 'function',
        function: {
          name: exposedName,
          description: `[MCP ${this.name}] ${tool.description || tool.name || 'MCP tool'}`,
          parameters: schema,
        },
      };
    });
  }

  async call(exposedName: string, args: any): Promise<string> {
    await this.start();
    const target = this.toolMap.get(exposedName);
    if (!target) throw new Error(`Unknown MCP tool: ${exposedName}`);
    const result = await this._request('tools/call', { name: target.toolName, arguments: args || {} }, 120_000);
    if (result && result.isError) {
      const text = this._contentText(result);
      throw new Error(text || 'MCP tool returned an error.');
    }
    return this._contentText(result) || '(MCP tool returned no output)';
  }

  _contentText(result: any): string {
    const content = result && Array.isArray(result.content) ? result.content : [];
    const parts = content.map((item: any) => {
      if (!item) return '';
      if (item.type === 'text' && typeof item.text === 'string') return item.text;
      if (item.type === 'resource' && item.resource && typeof item.resource.text === 'string') return item.resource.text;
      return JSON.stringify(item);
    });
    return parts.filter(Boolean).join('\n');
  }

  stop() {
    this.connected = false;
    const child = this.child;
    this.child = null;
    if (child) {
      try {
        child.kill();
      } catch {}
    }
  }
}

class McpClientManager {
  configStore: any;
  connections = new Map<string, McpServerConnection>();

  constructor({ configStore }: any) {
    this.configStore = configStore;
  }

  _configs(): Record<string, any> {
    const servers = this.configStore.getMcpServers();
    return servers && typeof servers === 'object' ? servers : {};
  }

  _connection(name: string): McpServerConnection {
    let connection = this.connections.get(name);
    if (!connection) {
      connection = new McpServerConnection(name, this._configs()[name]);
      this.connections.set(name, connection);
    }
    return connection;
  }

  async getToolDefinitions(): Promise<any[]> {
    const configs = this._configs();
    for (const name of Object.keys(this.connections)) {
      if (!configs[name]) {
        this.connections.get(name)?.stop();
        this.connections.delete(name);
      }
    }
    const definitions: any[] = [];
    for (const name of Object.keys(configs)) {
      const connection = this._connection(name);
      try {
        await connection.start();
        definitions.push(...connection.definitions());
      } catch {}
    }
    return definitions;
  }

  async callTool(exposedName: string, args: any): Promise<string> {
    for (const name of Object.keys(this._configs())) {
      const connection = this._connection(name);
      try {
        await connection.start();
      } catch {
        continue;
      }
      if (connection.toolMap.has(exposedName)) return connection.call(exposedName, args);
    }
    throw new Error(`Unknown MCP tool: ${exposedName}`);
  }

  isMcpTool(exposedName: string): boolean {
    return typeof exposedName === 'string' && exposedName.startsWith('mcp__');
  }

  status(): any[] {
    const configs = this._configs();
    return Object.keys(configs).map((name) => {
      const connection = this.connections.get(name);
      return {
        name,
        command: configs[name] && configs[name].command,
        args: configs[name] && Array.isArray(configs[name].args) ? configs[name].args : [],
        connected: Boolean(connection && connection.connected),
        error: connection ? connection.error : '',
        tools: connection ? connection.definitions().map((definition: any) => ({ name: definition.function.name, description: definition.function.description })) : [],
      };
    });
  }

  async refresh(): Promise<any[]> {
    this.stopAll();
    await this.getToolDefinitions();
    return this.status();
  }

  stopAll() {
    for (const connection of this.connections.values()) connection.stop();
    this.connections.clear();
  }
}

module.exports = { McpClientManager };
