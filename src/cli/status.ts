/**
 * status 命令 - 查看状态
 */

import { Command } from 'commander';
import chalk from 'chalk';
import { getSystemProxyState } from '../platform';
import { isCertTrusted, getCACertificate } from '../cert';
import { getConfigDir } from '../config';

export const statusCommand = new Command('status')
  .description('Show current status')
  .action(async () => {
    console.log();
    console.log(chalk.bold('Mirros Status'));
    console.log(chalk.gray('─'.repeat(40)));

    // 配置目录
    console.log(chalk.gray('Config directory: ') + getConfigDir());

    // CA 证书状态
    const certTrusted = await isCertTrusted();
    const certExists = getCACertificate() !== null;
    console.log(
      chalk.gray('CA certificate: ') +
      (certExists
        ? certTrusted
          ? chalk.green('installed and trusted ✓')
          : chalk.yellow('installed but not trusted')
        : chalk.red('not generated'))
    );

    // 系统代理状态
    const proxyState = await getSystemProxyState();
    console.log(
      chalk.gray('System proxy: ') +
      (proxyState.enabled
        ? chalk.green(`enabled (${proxyState.httpProxy})`)
        : chalk.gray('disabled'))
    );

    console.log();
  });
