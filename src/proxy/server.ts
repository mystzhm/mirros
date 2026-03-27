/**
 * HTTP/HTTPS 代理服务器 (重构版)
 * 使用更健壮的 MITM 实现
 */

import * as net from 'net';
import * as http from 'http';
import * as https from 'https';
import * as tls from 'tls';
import * as stream from 'stream';
import { RewriteEngine } from '../rewrite';
import { getCACertificate, generateDomainCertificate } from '../cert';
import { EventEmitter } from 'events';

export interface ProxyServerOptions {
  port?: number;
  host?: string;
  verbose?: boolean;
}

export interface RequestStats {
  total: number;
  http: number;
  https: number;
  rewritten: number;
  errors: number;
  bytesIn: number;
  bytesOut: number;
}

export class ProxyServer extends EventEmitter {
  private server: http.Server | null = null;
  private options: Required<ProxyServerOptions>;
  private rewriteEngine: RewriteEngine;
  private certCache: Map<string, { cert: string; key: string }> = new Map();
  private isRunning = false;
  private stats: RequestStats = {
    total: 0,
    http: 0,
    https: 0,
    rewritten: 0,
    errors: 0,
    bytesIn: 0,
    bytesOut: 0,
  };

  constructor(rewriteEngine: RewriteEngine, options: ProxyServerOptions = {}) {
    super();
    this.options = {
      port: options.port ?? 3128,
      host: options.host ?? '127.0.0.1',
      verbose: options.verbose ?? false,
    };
    this.rewriteEngine = rewriteEngine;
  }

  /**
   * 启动代理服务器
   */
  async start(): Promise<void> {
    if (this.isRunning) {
      return;
    }

    this.server = http.createServer((req, res) => {
      this.handleHttpRequest(req, res);
    });

    // 处理 CONNECT 请求 (HTTPS)
    this.server.on('connect', (req: http.IncomingMessage, clientSocket: net.Socket, head: Buffer) => {
      this.handleConnect(req, clientSocket, head);
    });

    // 错误处理
    this.server.on('error', (error) => {
      this.emit('error', error);
      if (this.options.verbose) {
        console.error('[Proxy] Server error:', error.message);
      }
    });

    // 客户端连接错误
    this.server.on('clientError', (error, socket) => {
      if (this.options.verbose) {
        console.error('[Proxy] Client error:', error.message);
      }
      if (socket.writable) {
        socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
      }
    });

    return new Promise((resolve, reject) => {
      this.server!.listen(this.options.port, this.options.host, () => {
        this.isRunning = true;
        this.emit('start', { port: this.options.port, host: this.options.host });
        resolve();
      });

      this.server!.on('error', reject);
    });
  }

  /**
   * 停止代理服务器
   */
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
          this.emit('stop');
          resolve();
        }
      });
    });
  }

  /**
   * 获取服务器地址
   */
  getAddress(): string {
    return `${this.options.host}:${this.options.port}`;
  }

  /**
   * 检查是否正在运行
   */
  running(): boolean {
    return this.isRunning;
  }

  /**
   * 获取请求统计
   */
  getStats(): RequestStats {
    return { ...this.stats };
  }

  /**
   * 重置统计
   */
  resetStats(): void {
    this.stats = {
      total: 0,
      http: 0,
      https: 0,
      rewritten: 0,
      errors: 0,
      bytesIn: 0,
      bytesOut: 0,
    };
  }

  /**
   * 处理 HTTP 请求
   */
  private handleHttpRequest(req: http.IncomingMessage, res: http.ServerResponse): void {
    this.stats.total++;
    this.stats.http++;

    const startTime = Date.now();
    let reqUrl: string;

    try {
      // HTTP 请求的 URL 是完整 URL
      reqUrl = req.url!;
    } catch {
      res.writeHead(400);
      res.end('Bad Request');
      this.stats.errors++;
      return;
    }

    let parsed: URL;
    try {
      parsed = new URL(reqUrl);
    } catch {
      res.writeHead(400);
      res.end('Invalid URL');
      this.stats.errors++;
      return;
    }

    // 应用 URL 重写规则
    const newUrl = this.rewriteEngine.rewrite(reqUrl);
    const targetUrl = newUrl || reqUrl;
    const targetParsed = new URL(targetUrl);

    if (newUrl) {
      this.stats.rewritten++;
    }

    if (this.options.verbose) {
      const rewriteMark = newUrl ? ' [REWRITTEN]' : '';
      console.log(`[HTTP${rewriteMark}] ${req.method} ${reqUrl}${newUrl ? ' -> ' + targetUrl : ''}`);
    }

    // 发出请求事件
    this.emit('request', {
      protocol: 'http',
      method: req.method,
      url: reqUrl,
      targetUrl,
      rewritten: !!newUrl,
    });

    const proxyReq = http.request(
      {
        hostname: targetParsed.hostname,
        port: targetParsed.port || 80,
        path: targetParsed.pathname + targetParsed.search,
        method: req.method,
        headers: this.rewriteHeaders(req.headers, targetParsed.host),
        timeout: 30000,
      },
      (proxyRes) => {
        const duration = Date.now() - startTime;

        if (this.options.verbose) {
          console.log(`[HTTP] ${proxyRes.statusCode} ${reqUrl} (${duration}ms)`);
        }

        // 发出响应事件
        this.emit('response', {
          protocol: 'http',
          url: reqUrl,
          statusCode: proxyRes.statusCode,
          duration,
          bytes: proxyRes.headers['content-length']
            ? parseInt(proxyRes.headers['content-length'] as string, 10)
            : 0,
        });

        res.writeHead(proxyRes.statusCode!, proxyRes.headers);
        proxyRes.pipe(res);
      }
    );

    proxyReq.on('error', (error) => {
      this.stats.errors++;
      this.emit('error', error);

      if (this.options.verbose) {
        console.error(`[HTTP] Error for ${reqUrl}:`, error.message);
      }

      if (!res.headersSent) {
        res.writeHead(502);
        res.end('Bad Gateway');
      }
    });

    req.pipe(proxyReq);
  }

  /**
   * 处理 CONNECT 请求 (HTTPS)
   */
  private handleConnect(
    req: http.IncomingMessage,
    clientSocket: net.Socket,
    head: Buffer
  ): void {
    this.stats.total++;
    this.stats.https++;

    const startTime = Date.now();
    const [hostname, portStr] = req.url!.split(':');
    const port = parseInt(portStr, 10) || 443;

    if (this.options.verbose) {
      console.log(`[HTTPS] CONNECT ${hostname}:${port}`);
    }

    // 检查是否需要 MITM (只有需要重写的域名才进行 MITM)
    const needsMitm = this.needsMitm(hostname);

    if (!needsMitm) {
      // 直接隧道转发
      this.tunnelConnect(hostname, port, clientSocket, head, startTime);
    } else {
      // MITM 处理
      this.mitmConnect(hostname, port, clientSocket, head, startTime);
    }
  }

  /**
   * 检查域名是否需要 MITM
   */
  private needsMitm(hostname: string): boolean {
    // 白名单域名不需要 MITM
    if (this.rewriteEngine.isWhitelisted(hostname)) {
      return false;
    }

    // 检查是否有匹配的重写规则
    const testUrl = `https://${hostname}/`;
    return this.rewriteEngine.rewrite(testUrl) !== null;
  }

  /**
   * 直接隧道转发 (白名单域名)
   */
  private tunnelConnect(
    hostname: string,
    port: number,
    clientSocket: net.Socket,
    head: Buffer,
    startTime: number
  ): void {
    const proxySocket = net.connect(port, hostname, () => {
      const duration = Date.now() - startTime;

      this.emit('tunnel', {
        hostname,
        port,
        duration,
      });

      clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n');

      if (head.length > 0) {
        proxySocket.write(head);
      }

      // 双向管道
      proxySocket.pipe(clientSocket);
      clientSocket.pipe(proxySocket);

      // 统计流量
      proxySocket.on('data', (data) => {
        this.stats.bytesOut += data.length;
      });
      clientSocket.on('data', (data) => {
        this.stats.bytesIn += data.length;
      });
    });

    proxySocket.on('error', (error) => {
      this.stats.errors++;
      this.emit('error', error);

      if (this.options.verbose) {
        console.error(`[HTTPS] Tunnel error for ${hostname}:${port}:`, error.message);
      }

      if (clientSocket.writable) {
        clientSocket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');
      }
    });

    clientSocket.on('error', (error) => {
      if (this.options.verbose) {
        console.error(`[HTTPS] Client error for ${hostname}:${port}:`, error.message);
      }
      proxySocket.destroy();
    });
  }

  /**
   * MITM 连接处理
   */
  private mitmConnect(
    hostname: string,
    port: number,
    clientSocket: net.Socket,
    head: Buffer,
    startTime: number
  ): void {
    let certs: { cert: string; key: string };

    try {
      certs = this.getCertificate(hostname);
    } catch (error: any) {
      this.stats.errors++;
      this.emit('error', error);

      if (clientSocket.writable) {
        clientSocket.end('HTTP/1.1 500 Internal Server Error\r\n\r\n');
      }
      return;
    }

    // 创建 TLS 服务器上下文
    const tlsOptions: tls.TlsOptions = {
      cert: certs.cert,
      key: certs.key,
      minVersion: 'TLSv1.2',
    };

    // 响应 CONNECT 请求
    clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n');

    // 升级为 TLS 连接
    const tlsSocket = new tls.TLSSocket(clientSocket, {
      isServer: true,
      server: tls.createServer(tlsOptions),
      secureContext: tls.createSecureContext(tlsOptions),
    });

    // 处理 TLS 握手完成
    tlsSocket.on('secure', () => {
      const duration = Date.now() - startTime;

      this.emit('mitm', {
        hostname,
        port,
        duration,
      });

      // 处理 HTTPS 请求
      this.handleHttpsConnection(hostname, port, tlsSocket);
    });

    // 错误处理
    tlsSocket.on('error', (error) => {
      this.stats.errors++;

      if (this.options.verbose) {
        console.error(`[HTTPS] TLS error for ${hostname}:`, error.message);
      }
    });

    // 处理缓冲数据
    if (head.length > 0) {
      clientSocket.unshift(head);
    }
  }

  /**
   * 处理 HTTPS 连接 (已解密)
   */
  private handleHttpsConnection(
    hostname: string,
    port: number,
    tlsSocket: tls.TLSSocket
  ): void {
    // 使用 HTTP 解析器处理请求
    const parser = new HttpParser(hostname, port, tlsSocket, this.options.verbose);

    parser.on('request', (request) => {
      // 应用 URL 重写
      const originalUrl = `https://${hostname}${request.path}`;
      const newUrl = this.rewriteEngine.rewrite(originalUrl);

      if (newUrl) {
        this.stats.rewritten++;
      }

      if (this.options.verbose) {
        const rewriteMark = newUrl ? ' [REWRITTEN]' : '';
        console.log(`[HTTPS${rewriteMark}] ${request.method} ${originalUrl}${newUrl ? ' -> ' + newUrl : ''}`);
      }

      // 发出请求事件
      this.emit('request', {
        protocol: 'https',
        method: request.method,
        url: originalUrl,
        targetUrl: newUrl || originalUrl,
        rewritten: !!newUrl,
      });

      // 转发请求
      this.forwardHttpsRequest(tlsSocket, request, newUrl || originalUrl);
    });

    parser.on('error', (error) => {
      this.stats.errors++;

      if (this.options.verbose) {
        console.error(`[HTTPS] Parser error for ${hostname}:`, error.message);
      }
    });
  }

  /**
   * 转发 HTTPS 请求
   */
  private forwardHttpsRequest(
    clientSocket: tls.TLSSocket,
    request: { method: string; path: string; headers: http.IncomingHttpHeaders; body?: Buffer },
    targetUrl: string
  ): void {
    const parsed = new URL(targetUrl);
    const startTime = Date.now();

    const proxyReq = https.request(
      {
        hostname: parsed.hostname,
        port: parsed.port || 443,
        path: parsed.pathname + parsed.search,
        method: request.method,
        headers: this.rewriteHeaders(request.headers, parsed.host),
        timeout: 30000,
        rejectUnauthorized: false, // 允许自签名证书
      },
      (proxyRes) => {
        const duration = Date.now() - startTime;

        if (this.options.verbose) {
          console.log(`[HTTPS] ${proxyRes.statusCode} ${targetUrl} (${duration}ms)`);
        }

        // 发出响应事件
        this.emit('response', {
          protocol: 'https',
          url: targetUrl,
          statusCode: proxyRes.statusCode,
          duration,
          bytes: proxyRes.headers['content-length']
            ? parseInt(proxyRes.headers['content-length'] as string, 10)
            : 0,
        });

        // 构建响应头
        let responseHeaders = `HTTP/1.1 ${proxyRes.statusCode} ${proxyRes.statusMessage}\r\n`;
        for (const [key, value] of Object.entries(proxyRes.headers)) {
          if (value !== undefined && key.toLowerCase() !== 'transfer-encoding') {
            responseHeaders += `${key}: ${Array.isArray(value) ? value.join(', ') : value}\r\n`;
          }
        }
        responseHeaders += '\r\n';

        clientSocket.write(responseHeaders);
        proxyRes.pipe(clientSocket);

        // 统计流量
        proxyRes.on('data', (data) => {
          this.stats.bytesOut += data.length;
        });
      }
    );

    proxyReq.on('error', (error) => {
      this.stats.errors++;
      this.emit('error', error);

      if (this.options.verbose) {
        console.error(`[HTTPS] Error for ${targetUrl}:`, error.message);
      }

      // 发送错误响应
      const errorResponse = 'HTTP/1.1 502 Bad Gateway\r\nContent-Length: 11\r\n\r\nBad Gateway';
      clientSocket.write(errorResponse);
    });

    // 发送请求体
    if (request.body && request.body.length > 0) {
      proxyReq.write(request.body);
      this.stats.bytesIn += request.body.length;
    }

    proxyReq.end();
  }

  /**
   * 重写请求头
   */
  private rewriteHeaders(
    headers: http.IncomingHttpHeaders,
    targetHost: string
  ): http.OutgoingHttpHeaders {
    const result: http.OutgoingHttpHeaders = { ...headers };

    // 更新 Host 头
    result.host = targetHost;

    // 移除可能导致问题的头
    delete result['proxy-connection'];
    delete result['connection'];

    return result;
  }

  /**
   * 获取域名证书 (缓存或生成)
   */
  private getCertificate(hostname: string): { cert: string; key: string } {
    if (this.certCache.has(hostname)) {
      return this.certCache.get(hostname)!;
    }

    const ca = getCACertificate();
    if (!ca) {
      throw new Error('CA certificate not found. Please run "mirros trust-cert" first.');
    }

    const { cert, key } = generateDomainCertificate(ca.cert, ca.key, hostname);
    this.certCache.set(hostname, { cert, key });

    return { cert, key };
  }
}

/**
 * HTTP 请求解析器
 * 用于解析 TLS 解密后的 HTTP 请求
 */
class HttpParser extends EventEmitter {
  private buffer: Buffer = Buffer.alloc(0);
  private hostname: string;
  private port: number;
  private socket: tls.TLSSocket;
  private verbose: boolean;
  private requestInProgress = false;

  constructor(hostname: string, port: number, socket: tls.TLSSocket, verbose: boolean) {
    super();
    this.hostname = hostname;
    this.port = port;
    this.socket = socket;
    this.verbose = verbose;

    socket.on('data', (data) => {
      this.handleData(data);
    });
  }

  private handleData(data: Buffer): void {
    this.buffer = Buffer.concat([this.buffer, data]);

    // 尝试解析完整的 HTTP 请求
    while (this.buffer.length > 0) {
      const request = this.tryParseRequest();
      if (!request) {
        break;
      }

      this.emit('request', request);
    }
  }

  private tryParseRequest(): { method: string; path: string; headers: http.IncomingHttpHeaders; body?: Buffer } | null {
    // 查找请求头结束位置
    const headerEnd = this.buffer.indexOf('\r\n\r\n');
    if (headerEnd === -1) {
      return null;
    }

    const headerPart = this.buffer.slice(0, headerEnd).toString();
    const bodyStart = headerEnd + 4;

    // 解析请求行
    const lines = headerPart.split('\r\n');
    const requestLine = lines[0];
    const [method, path, httpVersion] = requestLine.split(' ');

    if (!method || !path) {
      this.emit('error', new Error('Invalid request line'));
      this.buffer = Buffer.alloc(0);
      return null;
    }

    // 解析请求头
    const headers: http.IncomingHttpHeaders = {};
    for (let i = 1; i < lines.length; i++) {
      const colonIndex = lines[i].indexOf(':');
      if (colonIndex > 0) {
        const key = lines[i].slice(0, colonIndex).trim().toLowerCase();
        const value = lines[i].slice(colonIndex + 1).trim();
        headers[key] = value;
      }
    }

    // 解析请求体
    let body: Buffer | undefined;
    const contentLength = headers['content-length'] ? parseInt(headers['content-length'] as string, 10) : 0;

    if (contentLength > 0 && this.buffer.length >= bodyStart + contentLength) {
      body = this.buffer.slice(bodyStart, bodyStart + contentLength);
      this.buffer = this.buffer.slice(bodyStart + contentLength);
    } else if (contentLength > 0) {
      // 等待更多数据
      return null;
    } else {
      // 没有请求体
      body = this.buffer.slice(bodyStart);
      this.buffer = Buffer.alloc(0);
    }

    return { method, path, headers, body: body.length > 0 ? body : undefined };
  }
}
