/**
 * trust-cert 命令 - 安装 CA 证书
 */

import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import { ensureCACertificate, installCertificate } from '../cert';

export const trustCertCommand = new Command('trust-cert')
  .description('Install CA certificate to system trust store')
  .action(async () => {
    const spinner = ora('Installing CA certificate...').start();

    try {
      // 确保证书存在
      ensureCACertificate();

      // 安装证书
      const result = await installCertificate();

      if (result.success) {
        spinner.succeed(chalk.green(result.message));
      } else {
        spinner.warn(chalk.yellow(result.message));
      }
    } catch (error) {
      spinner.fail(chalk.red('Failed to install certificate.'));
      console.error(error);
      process.exit(1);
    }
  });
