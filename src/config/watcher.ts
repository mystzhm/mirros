/**
 * 配置热更新
 */

import * as fs from 'fs';
import * as path from 'path';
import { EventEmitter } from 'events';
import { loadMirrorsConfig, getConfigDir, MirrosConfig } from './loader';

export interface ConfigWatcherOptions {
  debounce?: number; // 防抖时间 (ms)
}

export class ConfigWatcher extends EventEmitter {
  private configPath: string;
  private userConfigPath: string;
  private watcher: fs.FSWatcher | null = null;
  private debounce: number;
  private debounceTimer: NodeJS.Timeout | null = null;

  constructor(options: ConfigWatcherOptions = {}) {
    super();
    this.debounce = options.debounce ?? 1000;
    this.configPath = path.join(__dirname, '..', '..', 'config', 'mirrors.yaml');
    this.userConfigPath = path.join(getConfigDir(), 'mirrors.yaml');
  }

  /**
   * 开始监听配置变化
   */
  start(): void {
    const dirs = [
      path.dirname(this.configPath),
      path.dirname(this.userConfigPath),
    ];

    // 去重
    const uniqueDirs = [...new Set(dirs)];

    for (const dir of uniqueDirs) {
      if (fs.existsSync(dir)) {
        this.watchDir(dir);
      }
    }
  }

  /**
   * 监听目录
   */
  private watchDir(dir: string): void {
    try {
      this.watcher = fs.watch(dir, (eventType, filename) => {
        if (filename && (filename === 'mirrors.yaml' || filename === 'config.yaml')) {
          this.onConfigChange();
        }
      });

      this.watcher.on('error', (error) => {
        this.emit('error', error);
      });
    } catch (error) {
      // 忽略监听错误
    }
  }

  /**
   * 配置变化处理
   */
  private onConfigChange(): void {
    // 防抖
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }

    this.debounceTimer = setTimeout(() => {
      try {
        const config = loadMirrorsConfig();
        this.emit('change', config);
      } catch (error) {
        this.emit('error', error);
      }
    }, this.debounce);
  }

  /**
   * 停止监听
   */
  stop(): void {
    if (this.watcher) {
      this.watcher.close();
      this.watcher = null;
    }

    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
  }
}
