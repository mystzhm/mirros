/**
 * Mirros - 开发源镜像加速工具
 * 核心类型定义
 */

// 规则动作类型
export type ActionType = 'domain_replace' | 'prefix_proxy' | 'regex_rewrite' | 'sni_modify' | 'abort';

// 规则匹配条件
export interface RuleMatch {
  domain: string;
  path_prefix?: string;
  path_pattern?: string;  // 正则表达式
}

// 规则动作
export interface RuleAction {
  type: ActionType;
  target?: string;        // domain_replace 用
  prefix?: string;        // prefix_proxy 用
  pattern?: string;       // regex_rewrite 用
  replacement?: string;   // regex_rewrite 用
  sni?: string;           // sni_modify 用
}

// 镜像规则
export interface MirrorRule {
  name: string;
  match: RuleMatch;
  action: RuleAction;
  enabled?: boolean;
}

// 配置设置
export interface Settings {
  default_timeout: string;
  max_retries: number;
}

// 完整配置
export interface MirrosConfig {
  version: string;
  settings: Settings;
  rules: MirrorRule[];
  whitelist: string[];
}

// 代理服务器选项
export interface ProxyServerOptions {
  port: number;
  host: string;
  verbose?: boolean;
}

// CA 证书信息
export interface CAInfo {
  certPath: string;
  keyPath: string;
  certPem: string;
  keyPem: string;
}

// 平台类型
export type Platform = 'darwin' | 'win32' | 'linux';

// 系统代理状态
export interface SystemProxyState {
  enabled: boolean;
  httpProxy?: string;
  httpsProxy?: string;
  originalConfig?: {
    httpProxy?: string;
    httpsProxy?: string;
  };
}
