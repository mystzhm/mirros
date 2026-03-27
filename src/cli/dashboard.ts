/**
 * dashboard 命令 - 启动 Web Dashboard
 */

import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import open from 'open';
import { ApiServer } from '../api';
import { ProxyServer } from '../proxy';
import { RewriteEngine } from '../rewrite';
import { loadMirrorsConfig, ensureConfigDir } from '../config';
import { ensureCACertificate } from '../cert';

export const dashboardCommand = new Command('dashboard')
  .description('Start the web dashboard')
  .option('-p, --port <port>', 'Dashboard port', '38080')
  .option('--no-open', 'Do not open browser automatically', false)
  .action(async (options) => {
    const spinner = ora('Starting dashboard...').start();

    try {
      ensureConfigDir();
      ensureCACertificate();

      // 加载配置
      const config = loadMirrorsConfig();
      const rewriteEngine = new RewriteEngine(config);

      // 创建代理服务器（可选，用于显示状态）
      const proxyServer = new ProxyServer(rewriteEngine, {
        port: 3128,
        verbose: false,
      });

      // 创建 API 服务器
      const apiServer = new ApiServer({
        port: parseInt(options.port, 10),
      });

      apiServer.setProxyServer(proxyServer);
      apiServer.setRewriteEngine(rewriteEngine);

      await apiServer.start();

      const dashboardUrl = apiServer.getDashboardUrl();

      spinner.succeed(chalk.green('Dashboard started!'));
      console.log();
      console.log(chalk.gray('  Dashboard URL: ') + chalk.cyan(dashboardUrl));
      console.log(chalk.gray('  API URL:       ') + chalk.cyan(`${dashboardUrl}api/status`));
      console.log();
      console.log(chalk.gray('Press Ctrl+C to stop.'));

      // 打开浏览器
      if (options.open) {
        try {
          await open(dashboardUrl);
        } catch {
          console.log(chalk.yellow('Could not open browser automatically.'));
        }
      }

      // 保持运行
      process.on('SIGINT', async () => {
        console.log();
        const stopSpinner = ora('Stopping dashboard...').start();
        try {
          await apiServer.stop();
          stopSpinner.succeed(chalk.green('Dashboard stopped.'));
          process.exit(0);
        } catch (e) {
          stopSpinner.fail(chalk.red('Failed to stop gracefully.'));
          process.exit(1);
        }
      });

      process.stdin.resume();
    } catch (error) {
      spinner.fail(chalk.red('Failed to start dashboard.'));
      console.error(error);
      process.exit(1);
    }
  });
