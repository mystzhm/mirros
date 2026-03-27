/**
 * 镜像源测速和自动切换
 * 支持多种开发语言和工具的镜像源
 */

import * as https from 'https';
import * as http from 'http';
import { URL } from 'url';

export interface MirrorEndpoint {
  name: string;
  url: string;
  testUrl?: string;  // 用于测试的 URL
  priority: number;
  enabled: boolean;
  lastCheck?: Date;
  latency?: number;
  available?: boolean;
}

export interface SpeedTestResult {
  name: string;
  url: string;
  latency: number;
  available: boolean;
  error?: string;
}

// 默认测试路径
const DEFAULT_TEST_PATHS: Record<string, string> = {
  // Python
  'pypi.org': '/simple/requests/',
  'repo.anaconda.com': '/pkgs/main/',
  // Node.js
  'registry.npmjs.org': '/lodash',
  'nodejs.org': '/dist/',
  // Java
  'repo1.maven.org': '/maven2/',
  'services.gradle.org': '/distributions/',
  // Go
  'proxy.golang.org': '/github.com/gin-gonic/gin/@v/list',
  // Rust
  'crates.io': '/api/v1/crates/serde',
  'static.rust-lang.org': '/dist/channel-rust-stable.toml',
  // Ruby
  'rubygems.org': '/api/v1/gems/rails.json',
  // PHP
  'repo.packagist.org': '/p/laravel/framework.json',
  // Docker
  'registry-1.docker.io': '/v2/',
  'gcr.io': '/v2/',
  'ghcr.io': '/v2/',
  'quay.io': '/v2/',
  // GitHub
  'github.com': '/',
  // HuggingFace
  'huggingface.co': '/',
  // Linux
  'dl-cdn.alpinelinux.org': '/alpine/',
  'archive.ubuntu.com': '/ubuntu/',
  'deb.debian.org': '/debian/',
  // Flutter
  'storage.googleapis.com': '/flutter_infra_release/releases/releases_linux.json',
  'pub.dev': '/api/packages/http',
  // Android
  'dl.google.com': '/dl/android/repository/',
};

// 镜像源配置 - 按类别组织
export const MIRROR_ENDPOINTS: Record<string, MirrorEndpoint[]> = {
  // ============== Python ==============
  'pypi.org': [
    { name: '清华源', url: 'https://pypi.tuna.tsinghua.edu.cn', priority: 1, enabled: true },
    { name: '阿里云', url: 'https://mirrors.aliyun.com/pypi', priority: 2, enabled: true },
    { name: '中科大', url: 'https://pypi.mirrors.ustc.edu.cn', priority: 3, enabled: true },
    { name: '豆瓣', url: 'https://pypi.doubanio.com', priority: 4, enabled: true },
    { name: '腾讯云', url: 'https://mirrors.cloud.tencent.com/pypi', priority: 5, enabled: true },
  ],
  'repo.anaconda.com': [
    { name: '清华源', url: 'https://mirrors.tuna.tsinghua.edu.cn/anaconda', priority: 1, enabled: true },
    { name: '中科大', url: 'https://mirrors.ustc.edu.cn/anaconda', priority: 2, enabled: true },
    { name: '北外', url: 'https://mirrors.bfsu.edu.cn/anaconda', priority: 3, enabled: true },
  ],

  // ============== Node.js ==============
  'registry.npmjs.org': [
    { name: 'npmmirror', url: 'https://registry.npmmirror.com', priority: 1, enabled: true },
    { name: '华为云', url: 'https://repo.huaweicloud.com/repository/npm', priority: 2, enabled: true },
    { name: '腾讯云', url: 'https://mirrors.cloud.tencent.com/npm', priority: 3, enabled: true },
  ],
  'nodejs.org': [
    { name: 'npmmirror', url: 'https://npmmirror.com/mirrors/node', priority: 1, enabled: true },
    { name: '清华源', url: 'https://mirrors.tuna.tsinghua.edu.cn/nodejs-release', priority: 2, enabled: true },
    { name: '中科大', url: 'https://mirrors.ustc.edu.cn/nodejs', priority: 3, enabled: true },
  ],

  // ============== Java ==============
  'repo1.maven.org': [
    { name: '阿里云', url: 'https://maven.aliyun.com/repository/central', priority: 1, enabled: true },
    { name: '华为云', url: 'https://repo.huaweicloud.com/repository/maven', priority: 2, enabled: true },
    { name: '腾讯云', url: 'https://mirrors.cloud.tencent.com/nexus/repository/maven-public', priority: 3, enabled: true },
  ],
  'services.gradle.org': [
    { name: '腾讯云', url: 'https://mirrors.cloud.tencent.com/gradle', priority: 1, enabled: true },
    { name: '阿里云', url: 'https://mirrors.aliyun.com/gradle', priority: 2, enabled: true },
  ],

  // ============== Go ==============
  'proxy.golang.org': [
    { name: '七牛云', url: 'https://goproxy.cn', priority: 1, enabled: true },
    { name: '阿里云', url: 'https://mirrors.aliyun.com/goproxy', priority: 2, enabled: true },
    { name: '官方中国', url: 'https://goproxy.io', priority: 3, enabled: true },
    { name: '字节跳动', url: 'https://goproxy.bytedance.cn', priority: 4, enabled: true },
  ],

  // ============== Rust ==============
  'crates.io': [
    { name: '清华大学 TUNA', url: 'https://mirrors.tuna.tsinghua.edu.cn/git/crates.io-index.git', priority: 1, enabled: true },
    { name: '中国科大', url: 'https://mirrors.ustc.edu.cn/crates.io-index', priority: 2, enabled: true },
    { name: '字节跳动', url: 'https://rsproxy.cn/crates.io-index', priority: 3, enabled: true },
  ],
  'static.rust-lang.org': [
    { name: 'rsproxy.cn', url: 'https://rsproxy.cn/rustup', priority: 1, enabled: true },
    { name: '清华源', url: 'https://mirrors.tuna.tsinghua.edu.cn/rustup', priority: 2, enabled: true },
    { name: '中科大', url: 'https://mirrors.ustc.edu.cn/rust-static', priority: 3, enabled: true },
  ],

  // ============== Ruby ==============
  'rubygems.org': [
    { name: 'Ruby China', url: 'https://gems.ruby-china.com', priority: 1, enabled: true },
    { name: '清华源', url: 'https://mirrors.tuna.tsinghua.edu.cn/rubygems', priority: 2, enabled: true },
  ],

  // ============== PHP ==============
  'repo.packagist.org': [
    { name: '阿里云', url: 'https://mirrors.aliyun.com/composer', priority: 1, enabled: true },
    { name: '腾讯云', url: 'https://mirrors.cloud.tencent.com/composer', priority: 2, enabled: true },
    { name: '华为云', url: 'https://repo.huaweicloud.com/repository/php', priority: 3, enabled: true },
  ],

  // ============== Docker ==============
  'registry-1.docker.io': [
    { name: 'DaoCloud', url: 'https://docker.m.daocloud.io', priority: 1, enabled: true },
    { name: '阿里云', url: 'https://registry.cn-hangzhou.aliyuncs.com', priority: 2, enabled: true },
    { name: '腾讯云', url: 'https://mirror.ccs.tencentyun.com', priority: 3, enabled: true },
    { name: '中科大', url: 'https://docker.mirrors.ustc.edu.cn', priority: 4, enabled: true },
    { name: '网易', url: 'https://hub-mirror.c.163.com', priority: 5, enabled: true },
  ],
  'gcr.io': [
    { name: 'DaoCloud', url: 'https://gcr.m.daocloud.io', priority: 1, enabled: true },
    { name: '阿里云', url: 'https://registry.cn-hangzhou.aliyuncs.com/gcr', priority: 2, enabled: true },
  ],
  'ghcr.io': [
    { name: 'DaoCloud', url: 'https://ghcr.m.daocloud.io', priority: 1, enabled: true },
  ],
  'quay.io': [
    { name: 'DaoCloud', url: 'https://quay.m.daocloud.io', priority: 1, enabled: true },
  ],

  // ============== GitHub ==============
  'github.com': [
    { name: 'ghproxy', url: 'https://ghproxy.com', priority: 1, enabled: true },
    { name: 'gitclone', url: 'https://gitclone.com', priority: 2, enabled: true },
    { name: 'hub.fastgit', url: 'https://hub.fastgit.xyz', priority: 3, enabled: true },
    { name: 'kgithub', url: 'https://kkgithub.com', priority: 4, enabled: true },
  ],

  // ============== HuggingFace ==============
  'huggingface.co': [
    { name: 'hf-mirror', url: 'https://hf-mirror.com', priority: 1, enabled: true },
    { name: '阿里云', url: 'https://huggingface-mirror.com', priority: 2, enabled: true },
  ],

  // ============== Linux ==============
  'dl-cdn.alpinelinux.org': [
    { name: '清华源', url: 'https://mirrors.tuna.tsinghua.edu.cn/alpine', priority: 1, enabled: true },
    { name: '中科大', url: 'https://mirrors.ustc.edu.cn/alpine', priority: 2, enabled: true },
    { name: '阿里云', url: 'https://mirrors.aliyun.com/alpine', priority: 3, enabled: true },
  ],
  'archive.ubuntu.com': [
    { name: '清华源', url: 'https://mirrors.tuna.tsinghua.edu.cn/ubuntu', priority: 1, enabled: true },
    { name: '中科大', url: 'https://mirrors.ustc.edu.cn/ubuntu', priority: 2, enabled: true },
    { name: '阿里云', url: 'https://mirrors.aliyun.com/ubuntu', priority: 3, enabled: true },
    { name: '华为云', url: 'https://repo.huaweicloud.com/ubuntu', priority: 4, enabled: true },
  ],
  'deb.debian.org': [
    { name: '清华源', url: 'https://mirrors.tuna.tsinghua.edu.cn/debian', priority: 1, enabled: true },
    { name: '中科大', url: 'https://mirrors.ustc.edu.cn/debian', priority: 2, enabled: true },
    { name: '阿里云', url: 'https://mirrors.aliyun.com/debian', priority: 3, enabled: true },
  ],

  // ============== Flutter/Dart ==============
  'storage.googleapis.com': [
    { name: 'Flutter CN', url: 'https://storage.flutter-io.cn', priority: 1, enabled: true },
    { name: '清华源', url: 'https://mirrors.tuna.tsinghua.edu.cn/flutter', priority: 2, enabled: true },
  ],
  'pub.dev': [
    { name: 'Flutter CN', url: 'https://pub.flutter-io.cn', priority: 1, enabled: true },
    { name: '腾讯云', url: 'https://mirrors.cloud.tencent.com/dart-pkg', priority: 2, enabled: true },
  ],

  // ============== Android ==============
  'dl.google.com': [
    { name: '清华源', url: 'https://mirrors.tuna.tsinghua.edu.cn/android', priority: 1, enabled: true },
    { name: '腾讯云', url: 'https://mirrors.cloud.tencent.com/AndroidSDK', priority: 2, enabled: true },
  ],

  // ============== Database ==============
  'download.redis.io': [
    { name: '清华源', url: 'https://mirrors.tuna.tsinghua.edu.cn/redis', priority: 1, enabled: true },
    { name: '华为云', url: 'https://repo.huaweicloud.com/redis', priority: 2, enabled: true },
  ],

  // ============== Kubernetes ==============
  'dl.k8s.io': [
    { name: '中科大', url: 'https://mirrors.ustc.edu.cn/kubernetes', priority: 1, enabled: true },
    { name: '阿里云', url: 'https://mirrors.aliyun.com/kubernetes', priority: 2, enabled: true },
  ],
};

// 源分类
export const SOURCE_CATEGORIES: Record<string, string[]> = {
  'Python': ['pypi.org', 'repo.anaconda.com'],
  'Node.js': ['registry.npmjs.org', 'nodejs.org'],
  'Java': ['repo1.maven.org', 'services.gradle.org'],
  'Go': ['proxy.golang.org'],
  'Rust': ['crates.io', 'static.rust-lang.org'],
  'Ruby': ['rubygems.org'],
  'PHP': ['repo.packagist.org'],
  'Docker': ['registry-1.docker.io', 'gcr.io', 'ghcr.io', 'quay.io'],
  'GitHub': ['github.com'],
  'AI/ML': ['huggingface.co'],
  'Linux': ['dl-cdn.alpinelinux.org', 'archive.ubuntu.com', 'deb.debian.org'],
  'Flutter': ['storage.googleapis.com', 'pub.dev'],
  'Android': ['dl.google.com'],
  'Database': ['download.redis.io'],
  'Kubernetes': ['dl.k8s.io'],
};

/**
 * 测试单个镜像源延迟
 */
export async function testMirrorLatency(
  endpoint: MirrorEndpoint,
  testPath: string = '/'
): Promise<SpeedTestResult> {
  const startTime = Date.now();
  const testUrl = endpoint.url + testPath;

  return new Promise((resolve) => {
    const url = new URL(testUrl);
    const client = url.protocol === 'https:' ? https : http;

    const req = client.request(
      testUrl,
      {
        method: 'HEAD',
        timeout: 5000,
      },
      (res) => {
        const latency = Date.now() - startTime;
        const available = res.statusCode !== undefined && res.statusCode < 500;

        resolve({
          name: endpoint.name,
          url: endpoint.url,
          latency,
          available,
        });
      }
    );

    req.on('error', (error) => {
      resolve({
        name: endpoint.name,
        url: endpoint.url,
        latency: -1,
        available: false,
        error: error.message,
      });
    });

    req.on('timeout', () => {
      req.destroy();
      resolve({
        name: endpoint.name,
        url: endpoint.url,
        latency: -1,
        available: false,
        error: 'Timeout',
      });
    });

    req.end();
  });
}

/**
 * 测试某个源的所有镜像
 */
export async function testSourceMirrors(
  sourceDomain: string
): Promise<SpeedTestResult[]> {
  const endpoints = MIRROR_ENDPOINTS[sourceDomain];
  if (!endpoints || endpoints.length === 0) {
    return [];
  }

  const testPath = DEFAULT_TEST_PATHS[sourceDomain] || '/';
  const results: SpeedTestResult[] = [];

  // 并行测试所有镜像
  const promises = endpoints
    .filter((e) => e.enabled)
    .map((endpoint) => testMirrorLatency(endpoint, testPath));

  const testResults = await Promise.all(promises);
  results.push(...testResults);

  // 按延迟排序
  return results.sort((a, b) => {
    if (!a.available && !b.available) return 0;
    if (!a.available) return 1;
    if (!b.available) return -1;
    return a.latency - b.latency;
  });
}

/**
 * 测试某个分类的所有镜像
 */
export async function testCategoryMirrors(
  category: string
): Promise<Record<string, SpeedTestResult[]>> {
  const sources = SOURCE_CATEGORIES[category];
  if (!sources) {
    return {};
  }

  const results: Record<string, SpeedTestResult[]> = {};

  for (const source of sources) {
    results[source] = await testSourceMirrors(source);
  }

  return results;
}

/**
 * 测试所有镜像源
 */
export async function testAllMirrors(): Promise<Record<string, SpeedTestResult[]>> {
  const results: Record<string, SpeedTestResult[]> = {};

  for (const source of Object.keys(MIRROR_ENDPOINTS)) {
    results[source] = await testSourceMirrors(source);
  }

  return results;
}

/**
 * 获取最快的镜像
 */
export function getFastestMirror(results: SpeedTestResult[]): SpeedTestResult | null {
  const available = results.filter((r) => r.available);
  if (available.length === 0) {
    return null;
  }

  return available.reduce((fastest, current) => {
    if (!fastest || current.latency < fastest.latency) {
      return current;
    }
    return fastest;
  });
}

/**
 * 获取所有支持的源列表
 */
export function getSupportedSources(): string[] {
  return Object.keys(MIRROR_ENDPOINTS);
}

/**
 * 获取所有分类
 */
export function getCategories(): string[] {
  return Object.keys(SOURCE_CATEGORIES);
}

/**
 * 格式化测速结果
 */
export function formatSpeedTestResults(results: SpeedTestResult[]): string {
  const lines: string[] = [];

  for (const result of results) {
    const status = result.available ? '✓' : '✗';
    const latency = result.available ? `${result.latency}ms` : 'N/A';

    lines.push(`${status} ${result.name.padEnd(15)} ${latency.padStart(8)}`);
  }

  return lines.join('\n');
}
