/**
 * URL 重写引擎
 */

import { MirrosConfig, MirrorRule } from '../types';

export class RewriteEngine {
  private rules: MirrorRule[] = [];
  private whitelist: Set<string> = new Set();

  constructor(config: MirrosConfig) {
    this.loadConfig(config);
  }

  private loadConfig(config: MirrosConfig): void {
    this.rules = config.rules.filter(rule => rule.enabled !== false);
    this.whitelist = new Set(config.whitelist || []);
  }

  /**
   * 检查域名是否在白名单中
   */
  isWhitelisted(hostname: string): boolean {
    // 精确匹配
    if (this.whitelist.has(hostname)) {
      return true;
    }

    // 通配符匹配
    for (const pattern of this.whitelist) {
      if (pattern.startsWith('*.')) {
        const suffix = pattern.slice(2); // 去掉 *.
        if (hostname.endsWith(suffix) || hostname === suffix.slice(1)) {
          return true;
        }
      }
    }

    return false;
  }

  /**
   * 匹配规则
   */
  private matchRule(rule: MirrorRule, hostname: string, pathname: string): boolean {
    const { match } = rule;

    // 域名匹配
    if (match.domain !== hostname && !hostname.endsWith('.' + match.domain)) {
      return false;
    }

    // 路径前缀匹配
    if (match.path_prefix && !pathname.startsWith(match.path_prefix)) {
      return false;
    }

    // 路径正则匹配
    if (match.path_pattern) {
      const regex = new RegExp(match.path_pattern);
      if (!regex.test(pathname)) {
        return false;
      }
    }

    return true;
  }

  /**
   * 重写 URL
   * @returns 重写后的 URL，如果不需要重写则返回 null
   */
  rewrite(url: string): string | null {
    try {
      const parsed = new URL(url);
      const hostname = parsed.hostname;
      const pathname = parsed.pathname;

      // 白名单检查
      if (this.isWhitelisted(hostname)) {
        return null;
      }

      // 查找匹配的规则
      for (const rule of this.rules) {
        if (this.matchRule(rule, hostname, pathname)) {
          const newUrl = this.applyAction(rule, url, parsed);
          if (newUrl) {
            return newUrl;
          }
        }
      }

      return null;
    } catch {
      return null;
    }
  }

  /**
   * 应用规则动作
   */
  private applyAction(rule: MirrorRule, originalUrl: string, parsed: URL): string | null {
    const { action } = rule;

    switch (action.type) {
      case 'domain_replace': {
        if (!action.target) return null;
        const newUrl = new URL(originalUrl);
        newUrl.hostname = action.target;
        return newUrl.toString();
      }

      case 'prefix_proxy': {
        if (!action.prefix) return null;
        return action.prefix + originalUrl;
      }

      case 'regex_rewrite': {
        if (!action.pattern || !action.replacement) return null;
        const regex = new RegExp(action.pattern);
        return originalUrl.replace(regex, action.replacement);
      }

      case 'sni_modify':
      case 'abort':
        // 这些动作在代理层面处理，不修改 URL
        return null;

      default:
        return null;
    }
  }

  /**
   * 获取所有规则
   */
  getRules(): MirrorRule[] {
    return [...this.rules];
  }

  /**
   * 重新加载配置
   */
  reload(config: MirrosConfig): void {
    this.loadConfig(config);
  }
}
