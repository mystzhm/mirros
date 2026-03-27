/**
 * 日志系统
 */

import * as fs from 'fs';
import * as path from 'path';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'silent';

export interface LoggerOptions {
  level?: LogLevel;
  file?: string;
  console?: boolean;
}

class Logger {
  private level: LogLevel;
  private logFile: string | null;
  private consoleOutput: boolean;
  private levels: Record<LogLevel, number> = {
    debug: 0,
    info: 1,
    warn: 2,
    error: 3,
    silent: 4,
  };

  constructor(options: LoggerOptions = {}) {
    this.level = options.level ?? 'info';
    this.logFile = options.file ?? null;
    this.consoleOutput = options.console ?? true;
  }

  setLevel(level: LogLevel): void {
    this.level = level;
  }

  setLogFile(file: string): void {
    this.logFile = file;
    const dir = path.dirname(file);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  private shouldLog(level: LogLevel): boolean {
    return this.levels[level] >= this.levels[this.level];
  }

  private formatMessage(level: LogLevel, message: string, ...args: unknown[]): string {
    const timestamp = new Date().toISOString();
    const formattedArgs = args.length > 0 ? ' ' + args.map(a => JSON.stringify(a)).join(' ') : '';
    return `[${timestamp}] [${level.toUpperCase()}] ${message}${formattedArgs}\n`;
  }

  private write(level: LogLevel, message: string, ...args: unknown[]): void {
    if (!this.shouldLog(level)) {
      return;
    }

    const formatted = this.formatMessage(level, message, ...args);

    if (this.consoleOutput) {
      const consoleMethod = level === 'debug' ? 'log' : level;
      const method = console[consoleMethod as keyof Console] as (message?: any, ...optionalParams: any[]) => void;
      if (typeof method === 'function') {
        method(formatted.trim());
      }
    }

    if (this.logFile) {
      fs.appendFileSync(this.logFile, formatted);
    }
  }

  debug(message: string, ...args: unknown[]): void {
    this.write('debug', message, ...args);
  }

  info(message: string, ...args: unknown[]): void {
    this.write('info', message, ...args);
  }

  warn(message: string, ...args: unknown[]): void {
    this.write('warn', message, ...args);
  }

  error(message: string, ...args: unknown[]): void {
    this.write('error', message, ...args);
  }
}

// 全局日志实例
let globalLogger: Logger | null = null;

export function createLogger(options?: LoggerOptions): Logger {
  return new Logger(options);
}

export function getLogger(): Logger {
  if (!globalLogger) {
    globalLogger = new Logger();
  }
  return globalLogger;
}

export function initLogger(options: LoggerOptions): Logger {
  globalLogger = new Logger(options);
  return globalLogger;
}

export const log = {
  debug: (message: string, ...args: unknown[]) => getLogger().debug(message, ...args),
  info: (message: string, ...args: unknown[]) => getLogger().info(message, ...args),
  warn: (message: string, ...args: unknown[]) => getLogger().warn(message, ...args),
  error: (message: string, ...args: unknown[]) => getLogger().error(message, ...args),
};
