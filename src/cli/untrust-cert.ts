/**
 * untrust-cert 命令 - 卸载 CA 证书
 */

import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import { uninstallCertificate, deleteCACertificate } from '../cert';

export const untrustCertCommand = new Command('untrust-cert')
  .description('Remove CA certificate from system trust store')
  .action(async () => {
    const spinner = ora('Removing CA certificate...').start();

    try {
      // 从系统信任存储中移除
      const result = await uninstallCertificate();

      if (result.success) {
        // 删除证书文件
        deleteCACertificate();
        spinner.succeed(chalk.green(result.message));
      } else {
        spinner.warn(chalk.yellow(result.message));
      }
    } catch (error) {
      spinner.fail(chalk.red('Failed to remove certificate.'));
      console.error(error);
      process.exit(1);
    }
  });
