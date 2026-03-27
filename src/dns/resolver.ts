/**
 * DNS 优选模块
 * 支持 DoH (DNS over HTTPS)
 */

import * as https from 'https';
import * as dns from 'dns';
import { promisify } from 'util';

const dnsLookup = promisify(dns.lookup);

export interface DNSServer {
  name: string;
  address: string;
  type: 'doh' | 'udp';
}

export interface DNSResult {
  address: string;
  family: 4 | 6;
  server: string;
  duration: number;
}

// 预定义的 DNS 服务器
export const DNS_SERVERS: DNSServer[] = [
  {
    name: 'cloudflare',
    address: 'https://1.1.1.1/dns-query',
    type: 'doh',
  },
  {
    name: 'google',
    address: 'https://8.8.8.8/dns-query',
    type: 'doh',
  },
  {
    name: 'alidns',
    address: 'https://dns.alidns.com/dns-query',
    type: 'doh',
  },
  {
    name: 'dnspod',
    address: 'https://doh.pub/dns-query',
    type: 'doh',
  },
];

// DNS 缓存
const cache = new Map<string, { result: DNSResult; expires: number }>();

/**
 * 使用 DoH 查询 DNS
 */
export async function queryDoH(
  hostname: string,
  server: DNSServer
): Promise<DNSResult> {
  const startTime = Date.now();

  return new Promise((resolve, reject) => {
    const url = `${server.address}?name=${encodeURIComponent(hostname)}&type=A`;

    const req = https.request(
      url,
      {
        method: 'GET',
        headers: {
          Accept: 'application/dns-json',
        },
        timeout: 5000,
      },
      (res) => {
        let data = '';

        res.on('data', (chunk) => {
          data += chunk;
        });

        res.on('end', () => {
          try {
            const json = JSON.parse(data);
            const answer = json.Answer?.[0];

            if (answer && answer.data) {
              resolve({
                address: answer.data,
                family: 4,
                server: server.name,
                duration: Date.now() - startTime,
              });
            } else {
              reject(new Error(`No DNS answer for ${hostname}`));
            }
          } catch (error) {
            reject(error);
          }
        });
      }
    );

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('DNS query timeout'));
    });

    req.end();
  });
}

/**
 * 使用系统 DNS 查询
 */
export async function querySystem(hostname: string): Promise<DNSResult> {
  const startTime = Date.now();
  const result = await dnsLookup(hostname);

  return {
    address: result.address,
    family: result.family as 4 | 6,
    server: 'system',
    duration: Date.now() - startTime,
  };
}

/**
 * 查询 DNS (带缓存)
 */
export async function resolve(
  hostname: string,
  options: {
    server?: string;
    cache?: boolean;
    cacheTTL?: number;
  } = {}
): Promise<DNSResult> {
  const cacheKey = `${hostname}:${options.server || 'default'}`;
  const cacheTTL = options.cacheTTL ?? 300000; // 5 分钟

  // 检查缓存
  if (options.cache !== false) {
    const cached = cache.get(cacheKey);
    if (cached && cached.expires > Date.now()) {
      return cached.result;
    }
  }

  let result: DNSResult;

  if (options.server) {
    const server = DNS_SERVERS.find((s) => s.name === options.server);
    if (!server) {
      throw new Error(`Unknown DNS server: ${options.server}`);
    }
    result = await queryDoH(hostname, server);
  } else {
    // 默认使用系统 DNS
    try {
      result = await querySystem(hostname);
    } catch {
      // 回退到 DoH
      result = await queryDoH(hostname, DNS_SERVERS[0]);
    }
  }

  // 更新缓存
  if (options.cache !== false) {
    cache.set(cacheKey, {
      result,
      expires: Date.now() + cacheTTL,
    });
  }

  return result;
}

/**
 * 测试 DNS 服务器速度
 */
export async function testDNSSpeed(hostname = 'www.google.com'): Promise<{ server: string; duration: number }[]> {
  const results: { server: string; duration: number }[] = [];

  // 测试系统 DNS
  try {
    const systemResult = await querySystem(hostname);
    results.push({ server: 'system', duration: systemResult.duration });
  } catch {
    // ignore
  }

  // 测试 DoH 服务器
  for (const server of DNS_SERVERS) {
    try {
      const result = await queryDoH(hostname, server);
      results.push({ server: server.name, duration: result.duration });
    } catch {
      // ignore
    }
  }

  // 按速度排序
  return results.sort((a, b) => a.duration - b.duration);
}

/**
 * 清除 DNS 缓存
 */
export function clearCache(): void {
  cache.clear();
}

/**
 * 获取缓存大小
 */
export function getCacheSize(): number {
  return cache.size;
}
