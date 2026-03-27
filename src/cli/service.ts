/**
 * service 命令 - 系统服务管理
 */

import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import {
  installService,
  uninstallService,
  startService,
  stopService,
  getServiceStatus,
} from '../service';

export const serviceCommand = new Command('service')
  .description('Manage system service')
  .command('install')
  .description('Install as system service')
  .action(async () => {
    const spinner = ora('Installing service...').start();

    try {
      const result = await installService();

      if (result.success) {
        spinner.succeed(chalk.green(result.message));
      } else {
        spinner.fail(chalk.yellow(result.message));
      }
    } catch (error: any) {
      spinner.fail(chalk.red('Failed to install service.'));
      console.error(error.message);
    }
  });

// 添加子命令
serviceCommand
  .command('uninstall')
  .description('Uninstall system service')
  .action(async () => {
    const spinner = ora('Uninstalling service...').start();

    try {
      const result = await uninstallService();

      if (result.success) {
        spinner.succeed(chalk.green(result.message));
      } else {
        spinner.fail(chalk.yellow(result.message));
      }
    } catch (error: any) {
      spinner.fail(chalk.red('Failed to uninstall service.'));
      console.error(error.message);
    }
  });

serviceCommand
  .command('start')
  .description('Start system service')
  .action(async () => {
    const spinner = ora('Starting service...').start();

    try {
      const result = await startService();

      if (result.success) {
        spinner.succeed(chalk.green(result.message));
      } else {
        spinner.fail(chalk.yellow(result.message));
      }
    } catch (error: any) {
      spinner.fail(chalk.red('Failed to start service.'));
      console.error(error.message);
    }
  });

serviceCommand
  .command('stop')
  .description('Stop system service')
  .action(async () => {
    const spinner = ora('Stopping service...').start();

    try {
      const result = await stopService();

      if (result.success) {
        spinner.succeed(chalk.green(result.message));
      } else {
        spinner.fail(chalk.yellow(result.message));
      }
    } catch (error: any) {
      spinner.fail(chalk.red('Failed to stop service.'));
      console.error(error.message);
    }
  });

serviceCommand
  .command('status')
  .description('Show service status')
  .action(async () => {
    try {
      const status = await getServiceStatus();

      console.log();
      console.log(chalk.bold('Service Status'));
      console.log(chalk.gray('─'.repeat(40)));

      console.log(
        chalk.gray('Installed: ') +
        (status.installed ? chalk.green('Yes') : chalk.red('No'))
      );

      console.log(
        chalk.gray('Running:   ') +
        (status.running ? chalk.green('Yes') : chalk.gray('No'))
      );

      console.log(
        chalk.gray('Enabled:   ') +
        (status.enabled ? chalk.green('Yes') : chalk.gray('No'))
      );

      if (status.pid) {
        console.log(chalk.gray('PID:       ') + status.pid);
      }

      console.log();
    } catch (error: any) {
      console.error(chalk.red('Failed to get service status.'));
      console.error(error.message);
    }
  });
