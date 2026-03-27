/**
 * stop 命令 - 停止代理服务
 */

import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import { restoreSystemProxy } from '../platform';

export const stopCommand = new Command('stop')
  .description('Stop the proxy server and restore system proxy settings')
  .action(async () => {
    const spinner = ora('Stopping mirros...').start();

    try {
      // 恢复系统代理设置
      await restoreSystemProxy();

      spinner.succeed(chalk.green('Mirros stopped and system proxy restored.'));
    } catch (error) {
      spinner.fail(chalk.red('Failed to stop mirros.'));
      console.error(error);
      process.exit(1);
    }
  });
