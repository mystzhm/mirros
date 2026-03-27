/**
 * stats 命令 - 查看请求统计
 */

import { Command } from 'commander';
import chalk from 'chalk';
import { getConfigDir } from '../config';
import * as fs from 'fs';
import * as path from 'path';

interface StoredStats {
  total: number;
  http: number;
  https: number;
  rewritten: number;
  errors: number;
  bytesIn: number;
  bytesOut: number;
  startTime: string;
}

export const statsCommand = new Command('stats')
  .description('Show proxy statistics')
  .option('-r, --reset', 'Reset statistics', false)
  .action((options) => {
    const statsFile = path.join(getConfigDir(), 'stats.json');

    if (options.reset) {
      if (fs.existsSync(statsFile)) {
        fs.unlinkSync(statsFile);
        console.log(chalk.green('Statistics reset.'));
      } else {
        console.log(chalk.gray('No statistics to reset.'));
      }
      return;
    }

    if (!fs.existsSync(statsFile)) {
      console.log(chalk.gray('No statistics available.'));
      console.log();
      console.log('Start the proxy with "mirros start" to collect statistics.');
      return;
    }

    try {
      const stats: StoredStats = JSON.parse(fs.readFileSync(statsFile, 'utf-8'));

      console.log();
      console.log(chalk.bold('Proxy Statistics'));
      console.log(chalk.gray('─'.repeat(40)));

      // 运行时间
      const startTime = new Date(stats.startTime);
      const uptime = Date.now() - startTime.getTime();
      console.log(chalk.gray('Started: ') + startTime.toLocaleString());
      console.log(chalk.gray('Uptime: ') + formatDuration(uptime));

      console.log();

      // 请求统计
      console.log(chalk.bold('Requests'));
      console.log(chalk.gray('  Total:    ') + chalk.cyan(stats.total.toLocaleString()));
      console.log(chalk.gray('  HTTP:     ') + stats.http.toLocaleString());
      console.log(chalk.gray('  HTTPS:    ') + stats.https.toLocaleString());
      console.log(chalk.gray('  Rewritten:') + chalk.green(stats.rewritten.toLocaleString()));
      console.log(chalk.gray('  Errors:   ') + (stats.errors > 0 ? chalk.red(stats.errors.toLocaleString()) : stats.errors.toLocaleString()));

      console.log();

      // 流量统计
      console.log(chalk.bold('Traffic'));
      console.log(chalk.gray('  In:  ') + formatBytes(stats.bytesIn));
      console.log(chalk.gray('  Out: ') + formatBytes(stats.bytesOut));

      // 重写率
      if (stats.total > 0) {
        console.log();
        const rewriteRate = ((stats.rewritten / stats.total) * 100).toFixed(1);
        console.log(chalk.gray('Rewrite rate: ') + chalk.cyan(rewriteRate + '%'));
      }
    } catch (error) {
      console.error(chalk.red('Failed to read statistics.'));
      console.error(error);
    }
  });

function formatDuration(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (days > 0) {
    return `${days}d ${hours % 24}h ${minutes % 60}m`;
  } else if (hours > 0) {
    return `${hours}h ${minutes % 60}m ${seconds % 60}s`;
  } else if (minutes > 0) {
    return `${minutes}m ${seconds % 60}s`;
  } else {
    return `${seconds}s`;
  }
}

function formatBytes(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (bytes >= 1024 && i < units.length - 1) {
    bytes /= 1024;
    i++;
  }
  return `${bytes.toFixed(2)} ${units[i]}`;
}
