/**
 * Web Dashboard 和 HTTP API 服务
 */

import * as http from 'http';
import * as fs from 'fs';
import * as path from 'path';
import { ProxyServer } from '../proxy';
import { RewriteEngine } from '../rewrite';
import { loadMirrorsConfig, MirrosConfig, getConfigDir } from '../config';
import { getServiceStatus } from '../service';
import { testSourceMirrors, testAllMirrors, getFastestMirror, MIRROR_ENDPOINTS, SOURCE_CATEGORIES } from '../speedtest';
import { isCertTrusted } from '../cert';

export interface ApiServerOptions {
  port?: number;
  host?: string;
}

export class ApiServer {
  private server: http.Server | null = null;
  private options: Required<ApiServerOptions>;
  private proxyServer: ProxyServer | null = null;
  private rewriteEngine: RewriteEngine | null = null;
  private isRunning = false;
  private startTime: Date = new Date();

  constructor(options: ApiServerOptions = {}) {
    this.options = {
      port: options.port ?? 38080,
      host: options.host ?? '127.0.0.1',
    };
  }

  setProxyServer(proxy: ProxyServer): void {
    this.proxyServer = proxy;
  }

  setRewriteEngine(engine: RewriteEngine): void {
    this.rewriteEngine = engine;
  }

  async start(): Promise<void> {
    if (this.isRunning) {
      return;
    }

    this.server = http.createServer((req, res) => {
      this.handleRequest(req, res);
    });

    return new Promise((resolve, reject) => {
      this.server!.listen(this.options.port, this.options.host, () => {
        this.isRunning = true;
        this.startTime = new Date();
        resolve();
      });

      this.server!.on('error', reject);
    });
  }

  async stop(): Promise<void> {
    if (!this.server || !this.isRunning) {
      return;
    }

    return new Promise((resolve, reject) => {
      this.server!.close((error) => {
        if (error) {
          reject(error);
        } else {
          this.isRunning = false;
          this.server = null;
          resolve();
        }
      });
    });
  }

  getAddress(): string {
    return `${this.options.host}:${this.options.port}`;
  }

  getDashboardUrl(): string {
    return `http://${this.options.host}:${this.options.port}/`;
  }

  private handleRequest(req: http.IncomingMessage, res: http.ServerResponse): void {
    const url = new URL(req.url!, `http://${req.headers.host}`);
    const pathname = url.pathname;

    // CORS
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    // 路由
    const routes: Record<string, () => void> = {
      '/': () => this.serveDashboard(req, res),
      '/api/health': () => this.handleHealth(res),
      '/api/status': () => this.handleStatus(res),
      '/api/stats': () => this.handleStats(res),
      '/api/rules': () => this.handleRules(req, res, url),
      '/api/rules/reload': () => this.handleRulesReload(req, res),
      '/api/speedtest': () => this.handleSpeedTest(res, url),
      '/api/sources': () => this.handleSources(res),
      '/api/categories': () => this.handleCategories(res),
      '/api/logs': () => this.handleLogs(res, url),
      '/api/config': () => this.handleConfig(req, res),
      '/api/cert/status': () => this.handleCertStatus(res),
    };

    const handler = routes[pathname];
    if (handler) {
      try {
        handler();
      } catch (error: any) {
        this.sendError(res, 500, error.message);
      }
    } else if (pathname.startsWith('/static/')) {
      this.serveStatic(req, res, pathname);
    } else {
      this.sendError(res, 404, 'Not found');
    }
  }

  private serveDashboard(req: http.IncomingMessage, res: http.ServerResponse): void {
    const html = this.getDashboardHtml();
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  }

  private serveStatic(req: http.IncomingMessage, res: http.ServerResponse, pathname: string): void {
    // 简单的静态文件服务
    this.sendError(res, 404, 'Static file not found');
  }

  private sendJson(res: http.ServerResponse, data: unknown, status = 200): void {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(data));
  }

  private sendError(res: http.ServerResponse, status: number, message: string): void {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: message }));
  }

  // API Handlers

  private handleHealth(res: http.ServerResponse): void {
    this.sendJson(res, { status: 'ok', timestamp: new Date().toISOString() });
  }

  private handleStatus(res: http.ServerResponse): void {
    const uptime = Date.now() - this.startTime.getTime();

    this.sendJson(res, {
      proxy: {
        running: this.proxyServer?.running() ?? false,
        address: this.proxyServer?.getAddress() ?? null,
      },
      api: {
        running: this.isRunning,
        address: this.getAddress(),
        uptime: uptime,
        startTime: this.startTime.toISOString(),
      },
    });
  }

  private handleStats(res: http.ServerResponse): void {
    const stats = this.proxyServer?.getStats() ?? null;
    this.sendJson(res, stats);
  }

  private handleRules(req: http.IncomingMessage, res: http.ServerResponse, url: URL): void {
    const source = url.searchParams.get('source');

    if (req.method === 'GET') {
      const rules = this.rewriteEngine?.getRules() ?? [];

      if (source) {
        const filtered = rules.filter(r => r.match.domain === source);
        this.sendJson(res, filtered);
      } else {
        this.sendJson(res, rules);
      }
    } else {
      this.sendError(res, 405, 'Method not allowed');
    }
  }

  private handleRulesReload(req: http.IncomingMessage, res: http.ServerResponse): void {
    if (req.method !== 'POST') {
      this.sendError(res, 405, 'Method not allowed');
      return;
    }

    try {
      const config = loadMirrorsConfig();
      this.rewriteEngine?.reload(config);
      this.sendJson(res, { success: true, rulesCount: config.rules.length });
    } catch (error: any) {
      this.sendError(res, 500, error.message);
    }
  }

  private async handleSpeedTest(res: http.ServerResponse, url: URL): Promise<void> {
    const source = url.searchParams.get('source');
    const category = url.searchParams.get('category');
    const all = url.searchParams.get('all') === 'true';

    try {
      let results;
      if (source) {
        results = await testSourceMirrors(source);
      } else if (category) {
        const { testCategoryMirrors } = await import('../speedtest');
        results = await testCategoryMirrors(category);
      } else if (all) {
        results = await testAllMirrors();
      } else {
        results = { sources: Object.keys(MIRROR_ENDPOINTS) };
      }

      this.sendJson(res, results);
    } catch (error: any) {
      this.sendError(res, 500, error.message);
    }
  }

  private handleSources(res: http.ServerResponse): void {
    const sources = Object.keys(MIRROR_ENDPOINTS).map(source => ({
      name: source,
      mirrors: (MIRROR_ENDPOINTS[source] || []).map(m => ({
        name: m.name,
        url: m.url,
        enabled: m.enabled,
      })),
    }));

    this.sendJson(res, sources);
  }

  private handleCategories(res: http.ServerResponse): void {
    this.sendJson(res, SOURCE_CATEGORIES);
  }

  private handleLogs(res: http.ServerResponse, url: URL): void {
    const lines = parseInt(url.searchParams.get('lines') || '100', 10);
    const logFile = path.join(getConfigDir(), 'logs', 'mirros.log');

    try {
      if (fs.existsSync(logFile)) {
        const content = fs.readFileSync(logFile, 'utf-8');
        const logLines = content.split('\n').slice(-lines);
        this.sendJson(res, { logs: logLines });
      } else {
        this.sendJson(res, { logs: [] });
      }
    } catch (error: any) {
      this.sendError(res, 500, error.message);
    }
  }

  private handleConfig(req: http.IncomingMessage, res: http.ServerResponse): void {
    if (req.method === 'GET') {
      try {
        const config = loadMirrorsConfig();
        this.sendJson(res, config);
      } catch (error: any) {
        this.sendError(res, 500, error.message);
      }
    } else {
      this.sendError(res, 405, 'Method not allowed');
    }
  }

  private async handleCertStatus(res: http.ServerResponse): Promise<void> {
    try {
      const trusted = await isCertTrusted();
      this.sendJson(res, { trusted });
    } catch (error: any) {
      this.sendError(res, 500, error.message);
    }
  }

  // Dashboard HTML
  private getDashboardHtml(): string {
    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Mirros Dashboard</title>
  <style>
    :root {
      --bg-primary: #0f172a;
      --bg-secondary: #1e293b;
      --bg-card: #334155;
      --text-primary: #f1f5f9;
      --text-secondary: #94a3b8;
      --accent: #3b82f6;
      --success: #22c55e;
      --warning: #eab308;
      --error: #ef4444;
      --border: #475569;
    }

    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }

    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
      background: var(--bg-primary);
      color: var(--text-primary);
      min-height: 100vh;
    }

    .container {
      max-width: 1400px;
      margin: 0 auto;
      padding: 20px;
    }

    header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 20px 0;
      border-bottom: 1px solid var(--border);
      margin-bottom: 30px;
    }

    .logo {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .logo h1 {
      font-size: 24px;
      font-weight: 600;
    }

    .logo .version {
      background: var(--accent);
      color: white;
      padding: 2px 8px;
      border-radius: 4px;
      font-size: 12px;
    }

    .status-badge {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 16px;
      background: var(--bg-secondary);
      border-radius: 20px;
    }

    .status-dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      animation: pulse 2s infinite;
    }

    .status-dot.running { background: var(--success); }
    .status-dot.stopped { background: var(--error); animation: none; }

    @keyframes pulse {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.5; }
    }

    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
      gap: 20px;
      margin-bottom: 30px;
    }

    .card {
      background: var(--bg-secondary);
      border-radius: 12px;
      padding: 20px;
      border: 1px solid var(--border);
    }

    .card-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 16px;
    }

    .card-title {
      font-size: 14px;
      color: var(--text-secondary);
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }

    .card-value {
      font-size: 32px;
      font-weight: 700;
      color: var(--text-primary);
    }

    .card-value.success { color: var(--success); }
    .card-value.warning { color: var(--warning); }
    .card-value.error { color: var(--error); }

    .stat-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 12px;
    }

    .stat-item {
      padding: 12px;
      background: var(--bg-card);
      border-radius: 8px;
    }

    .stat-label {
      font-size: 12px;
      color: var(--text-secondary);
      margin-bottom: 4px;
    }

    .stat-value {
      font-size: 18px;
      font-weight: 600;
    }

    .tabs {
      display: flex;
      gap: 4px;
      margin-bottom: 20px;
      background: var(--bg-secondary);
      padding: 4px;
      border-radius: 8px;
      width: fit-content;
    }

    .tab {
      padding: 10px 20px;
      border: none;
      background: transparent;
      color: var(--text-secondary);
      cursor: pointer;
      border-radius: 6px;
      font-size: 14px;
      transition: all 0.2s;
    }

    .tab:hover {
      color: var(--text-primary);
    }

    .tab.active {
      background: var(--accent);
      color: white;
    }

    .tab-content {
      display: none;
    }

    .tab-content.active {
      display: block;
    }

    table {
      width: 100%;
      border-collapse: collapse;
    }

    th, td {
      text-align: left;
      padding: 12px;
      border-bottom: 1px solid var(--border);
    }

    th {
      color: var(--text-secondary);
      font-weight: 500;
      font-size: 12px;
      text-transform: uppercase;
    }

    td {
      font-size: 14px;
    }

    tr:hover {
      background: var(--bg-card);
    }

    .tag {
      display: inline-block;
      padding: 4px 8px;
      border-radius: 4px;
      font-size: 12px;
      font-weight: 500;
    }

    .tag.green { background: rgba(34, 197, 94, 0.2); color: var(--success); }
    .tag.blue { background: rgba(59, 130, 246, 0.2); color: var(--accent); }
    .tag.yellow { background: rgba(234, 179, 8, 0.2); color: var(--warning); }
    .tag.red { background: rgba(239, 68, 68, 0.2); color: var(--error); }

    .btn {
      padding: 10px 20px;
      border: none;
      border-radius: 6px;
      cursor: pointer;
      font-size: 14px;
      font-weight: 500;
      transition: all 0.2s;
    }

    .btn-primary {
      background: var(--accent);
      color: white;
    }

    .btn-primary:hover {
      background: #2563eb;
    }

    .btn-secondary {
      background: var(--bg-card);
      color: var(--text-primary);
    }

    .btn-secondary:hover {
      background: var(--border);
    }

    .speed-bar {
      height: 8px;
      background: var(--bg-card);
      border-radius: 4px;
      overflow: hidden;
      width: 100px;
    }

    .speed-bar-fill {
      height: 100%;
      border-radius: 4px;
      transition: width 0.3s;
    }

    .speed-bar-fill.fast { background: var(--success); }
    .speed-bar-fill.medium { background: var(--warning); }
    .speed-bar-fill.slow { background: var(--error); }

    .log-viewer {
      background: #0f172a;
      border-radius: 8px;
      padding: 16px;
      font-family: 'Monaco', 'Menlo', monospace;
      font-size: 13px;
      max-height: 400px;
      overflow-y: auto;
    }

    .log-line {
      padding: 2px 0;
      color: var(--text-secondary);
    }

    .log-line.error { color: var(--error); }
    .log-line.warn { color: var(--warning); }
    .log-line.info { color: var(--accent); }

    .loading {
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 40px;
    }

    .spinner {
      width: 32px;
      height: 32px;
      border: 3px solid var(--border);
      border-top-color: var(--accent);
      border-radius: 50%;
      animation: spin 1s linear infinite;
    }

    @keyframes spin {
      to { transform: rotate(360deg); }
    }

    .actions {
      display: flex;
      gap: 10px;
    }

    .progress-ring {
      width: 60px;
      height: 60px;
    }

    .progress-ring circle {
      fill: none;
      stroke-width: 4;
    }

    .progress-ring .bg {
      stroke: var(--bg-card);
    }

    .progress-ring .fg {
      stroke: var(--success);
      stroke-linecap: round;
      transform: rotate(-90deg);
      transform-origin: 50% 50%;
    }

    .source-category {
      margin-bottom: 24px;
    }

    .category-title {
      font-size: 16px;
      font-weight: 600;
      margin-bottom: 12px;
      color: var(--accent);
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .category-title::before {
      content: '';
      width: 4px;
      height: 16px;
      background: var(--accent);
      border-radius: 2px;
    }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div class="logo">
        <h1>Mirros</h1>
        <span class="version">v0.1.0</span>
      </div>
      <div class="status-badge">
        <span class="status-dot" id="statusDot"></span>
        <span id="statusText">Loading...</span>
      </div>
    </header>

    <!-- Stats Cards -->
    <div class="grid">
      <div class="card">
        <div class="card-header">
          <span class="card-title">Total Requests</span>
        </div>
        <div class="card-value" id="totalRequests">0</div>
      </div>
      <div class="card">
        <div class="card-header">
          <span class="card-title">Rewritten</span>
        </div>
        <div class="card-value success" id="rewrittenRequests">0</div>
      </div>
      <div class="card">
        <div class="card-header">
          <span class="card-title">Errors</span>
        </div>
        <div class="card-value" id="errorRequests">0</div>
      </div>
      <div class="card">
        <div class="card-header">
          <span class="card-title">Traffic</span>
        </div>
        <div class="card-value" id="traffic">0 B</div>
      </div>
    </div>

    <!-- Tabs -->
    <div class="tabs">
      <button class="tab active" data-tab="overview">Overview</button>
      <button class="tab" data-tab="rules">Rules</button>
      <button class="tab" data-tab="speedtest">Speed Test</button>
      <button class="tab" data-tab="logs">Logs</button>
    </div>

    <!-- Tab Contents -->
    <div id="overview" class="tab-content active">
      <div class="card">
        <div class="card-header">
          <span class="card-title">Quick Stats</span>
        </div>
        <div class="stat-grid">
          <div class="stat-item">
            <div class="stat-label">HTTP Requests</div>
            <div class="stat-value" id="httpRequests">0</div>
          </div>
          <div class="stat-item">
            <div class="stat-label">HTTPS Requests</div>
            <div class="stat-value" id="httpsRequests">0</div>
          </div>
          <div class="stat-item">
            <div class="stat-label">Rewrite Rate</div>
            <div class="stat-value" id="rewriteRate">0%</div>
          </div>
          <div class="stat-item">
            <div class="stat-label">Uptime</div>
            <div class="stat-value" id="uptime">-</div>
          </div>
        </div>
      </div>

      <div class="card" style="margin-top: 20px;">
        <div class="card-header">
          <span class="card-title">Certificate Status</span>
        </div>
        <div id="certStatus" class="loading">
          <div class="spinner"></div>
        </div>
      </div>
    </div>

    <div id="rules" class="tab-content">
      <div class="card">
        <div class="card-header">
          <span class="card-title">Mirror Rules</span>
          <div class="actions">
            <button class="btn btn-secondary" onclick="reloadRules()">Reload</button>
          </div>
        </div>
        <div id="rulesTable" class="loading">
          <div class="spinner"></div>
        </div>
      </div>
    </div>

    <div id="speedtest" class="tab-content">
      <div class="card">
        <div class="card-header">
          <span class="card-title">Mirror Speed Test</span>
          <div class="actions">
            <select id="speedtestCategory" style="padding: 8px; border-radius: 6px; background: var(--bg-card); color: var(--text-primary); border: none;">
              <option value="">All Categories</option>
            </select>
            <button class="btn btn-primary" onclick="runSpeedTest()">Run Test</button>
          </div>
        </div>
        <div id="speedtestResults">
          <p style="color: var(--text-secondary);">Click "Run Test" to start speed testing mirrors.</p>
        </div>
      </div>
    </div>

    <div id="logs" class="tab-content">
      <div class="card">
        <div class="card-header">
          <span class="card-title">Recent Logs</span>
          <div class="actions">
            <button class="btn btn-secondary" onclick="refreshLogs()">Refresh</button>
          </div>
        </div>
        <div class="log-viewer" id="logViewer">
          <div class="log-line">Loading logs...</div>
        </div>
      </div>
    </div>
  </div>

  <script>
    // State
    let refreshInterval;

    // Initialize
    document.addEventListener('DOMContentLoaded', () => {
      initTabs();
      loadData();
      refreshInterval = setInterval(loadData, 5000);
    });

    // Tab switching
    function initTabs() {
      const tabs = document.querySelectorAll('.tab');
      tabs.forEach(tab => {
        tab.addEventListener('click', () => {
          tabs.forEach(t => t.classList.remove('active'));
          tab.classList.add('active');

          const tabId = tab.dataset.tab;
          document.querySelectorAll('.tab-content').forEach(content => {
            content.classList.remove('active');
          });
          document.getElementById(tabId).classList.add('active');

          // Load tab-specific data
          if (tabId === 'rules') loadRules();
          if (tabId === 'speedtest') loadCategories();
          if (tabId === 'logs') refreshLogs();
        });
      });
    }

    // API calls
    async function fetchApi(endpoint) {
      const response = await fetch('/api' + endpoint);
      return response.json();
    }

    // Load main data
    async function loadData() {
      try {
        const [status, stats] = await Promise.all([
          fetchApi('/status'),
          fetchApi('/stats')
        ]);

        // Update status
        const isRunning = status.proxy?.running;
        document.getElementById('statusDot').className = 'status-dot ' + (isRunning ? 'running' : 'stopped');
        document.getElementById('statusText').textContent = isRunning ? 'Running' : 'Stopped';

        // Update stats
        if (stats) {
          document.getElementById('totalRequests').textContent = formatNumber(stats.total || 0);
          document.getElementById('rewrittenRequests').textContent = formatNumber(stats.rewritten || 0);
          document.getElementById('errorRequests').textContent = formatNumber(stats.errors || 0);
          document.getElementById('errorRequests').className = 'card-value ' + (stats.errors > 0 ? 'error' : '');
          document.getElementById('traffic').textContent = formatBytes(stats.bytesOut || 0);

          document.getElementById('httpRequests').textContent = formatNumber(stats.http || 0);
          document.getElementById('httpsRequests').textContent = formatNumber(stats.https || 0);

          const rate = stats.total > 0 ? ((stats.rewritten / stats.total) * 100).toFixed(1) : 0;
          document.getElementById('rewriteRate').textContent = rate + '%';
        }

        // Update uptime
        if (status.api?.startTime) {
          const uptime = Date.now() - new Date(status.api.startTime).getTime();
          document.getElementById('uptime').textContent = formatDuration(uptime);
        }

        // Load cert status once
        loadCertStatus();
      } catch (error) {
        console.error('Failed to load data:', error);
      }
    }

    // Load certificate status
    async function loadCertStatus() {
      try {
        const cert = await fetchApi('/cert/status');
        const container = document.getElementById('certStatus');
        container.innerHTML = \`
          <div style="display: flex; align-items: center; gap: 16px;">
            <span class="tag \${cert.trusted ? 'green' : 'red'}">\${cert.trusted ? 'Trusted' : 'Not Trusted'}</span>
            <span style="color: var(--text-secondary);">
              \${cert.trusted ? 'CA certificate is installed and trusted.' : 'Run "mirros trust-cert" to install certificate.'}
            </span>
          </div>
        \`;
      } catch (error) {
        console.error('Failed to load cert status:', error);
      }
    }

    // Load rules
    async function loadRules() {
      const container = document.getElementById('rulesTable');
      container.innerHTML = '<div class="loading"><div class="spinner"></div></div>';

      try {
        const rules = await fetchApi('/rules');
        container.innerHTML = \`
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Domain</th>
                <th>Action</th>
                <th>Target</th>
              </tr>
            </thead>
            <tbody>
              \${rules.map(rule => \`
                <tr>
                  <td>\${rule.name}</td>
                  <td><code>\${rule.match.domain}</code></td>
                  <td><span class="tag blue">\${rule.action.type}</span></td>
                  <td>\${rule.action.target || rule.action.prefix || '-'}</td>
                </tr>
              \`).join('')}
            </tbody>
          </table>
        \`;
      } catch (error) {
        container.innerHTML = '<p style="color: var(--error);">Failed to load rules.</p>';
      }
    }

    // Reload rules
    async function reloadRules() {
      try {
        const result = await fetch('/api/rules/reload', { method: 'POST' }).then(r => r.json());
        alert(result.success ? 'Rules reloaded successfully!' : 'Failed to reload rules');
        loadRules();
      } catch (error) {
        alert('Failed to reload rules');
      }
    }

    // Load categories for speedtest
    async function loadCategories() {
      try {
        const categories = await fetchApi('/categories');
        const select = document.getElementById('speedtestCategory');
        select.innerHTML = '<option value="">All Categories</option>' +
          Object.keys(categories).map(cat => \`<option value="\${cat}">\${cat}</option>\`).join('');
      } catch (error) {
        console.error('Failed to load categories:', error);
      }
    }

    // Run speed test
    async function runSpeedTest() {
      const container = document.getElementById('speedtestResults');
      container.innerHTML = '<div class="loading"><div class="spinner"></div><span style="margin-left: 12px;">Testing mirrors...</span></div>';

      const category = document.getElementById('speedtestCategory').value;
      const url = category ? \`/speedtest?category=\${encodeURIComponent(category)}\` : '/speedtest?all=true';

      try {
        const results = await fetchApi(url);
        renderSpeedTestResults(results, category);
      } catch (error) {
        container.innerHTML = '<p style="color: var(--error);">Speed test failed.</p>';
      }
    }

    // Render speed test results
    function renderSpeedTestResults(results, category) {
      const container = document.getElementById('speedtestResults');

      if (category && !results.sources) {
        // Single category results
        let html = '';
        for (const [source, mirrors] of Object.entries(results)) {
          html += \`
            <div class="source-category">
              <div class="category-title">\${source}</div>
              <table>
                <thead>
                  <tr>
                    <th>Status</th>
                    <th>Mirror</th>
                    <th>Latency</th>
                    <th>Speed</th>
                  </tr>
                </thead>
                <tbody>
                  \${mirrors.map(m => \`
                    <tr>
                      <td><span class="tag \${m.available ? 'green' : 'red'}">\${m.available ? 'OK' : 'FAIL'}</span></td>
                      <td>\${m.name}</td>
                      <td>\${m.available ? m.latency + 'ms' : '-'}</td>
                      <td>
                        \${m.available ? \`
                          <div class="speed-bar">
                            <div class="speed-bar-fill \${m.latency < 200 ? 'fast' : m.latency < 500 ? 'medium' : 'slow'}"
                                 style="width: \${Math.max(10, 100 - m.latency / 10)%}"></div>
                          </div>
                        \` : '-'}
                      </td>
                    </tr>
                  \`).join('')}
                </tbody>
              </table>
            </div>
          \`;
        }
        container.innerHTML = html || '<p>No results.</p>';
      } else {
        container.innerHTML = '<p>Select a category and click "Run Test".</p>';
      }
    }

    // Refresh logs
    async function refreshLogs() {
      try {
        const data = await fetchApi('/logs?lines=100');
        const viewer = document.getElementById('logViewer');

        if (data.logs && data.logs.length > 0) {
          viewer.innerHTML = data.logs
            .filter(line => line.trim())
            .map(line => {
              let cls = 'log-line';
              if (line.includes('[ERROR]')) cls += ' error';
              else if (line.includes('[WARN]')) cls += ' warn';
              else if (line.includes('[INFO]')) cls += ' info';
              return \`<div class="\${cls}">\${escapeHtml(line)}</div>\`;
            })
            .join('');
        } else {
          viewer.innerHTML = '<div class="log-line">No logs available.</div>';
        }
      } catch (error) {
        console.error('Failed to load logs:', error);
      }
    }

    // Utilities
    function formatNumber(n) {
      if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
      if (n >= 1000) return (n / 1000).toFixed(1) + 'K';
      return n.toString();
    }

    function formatBytes(bytes) {
      const units = ['B', 'KB', 'MB', 'GB', 'TB'];
      let i = 0;
      while (bytes >= 1024 && i < units.length - 1) {
        bytes /= 1024;
        i++;
      }
      return bytes.toFixed(1) + ' ' + units[i];
    }

    function formatDuration(ms) {
      const seconds = Math.floor(ms / 1000);
      const minutes = Math.floor(seconds / 60);
      const hours = Math.floor(minutes / 60);
      const days = Math.floor(hours / 24);

      if (days > 0) return days + 'd ' + (hours % 24) + 'h';
      if (hours > 0) return hours + 'h ' + (minutes % 60) + 'm';
      if (minutes > 0) return minutes + 'm ' + (seconds % 60) + 's';
      return seconds + 's';
    }

    function escapeHtml(text) {
      const div = document.createElement('div');
      div.textContent = text;
      return div.innerHTML;
    }
  </script>
</body>
</html>`;
  }
}
