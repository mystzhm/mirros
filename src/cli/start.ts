/**
 * start 命令 - 启动代理服务
 */

import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import * as fs from 'fs';
import * as path from 'path';
import { ProxyServer } from '../proxy';
import { RewriteEngine } from '../rewrite';
import { loadMirrorsConfig, ensureConfigDir, getConfigDir } from '../config';
import { ensureCACertificate, isCertTrusted } from '../cert';
import { setSystemProxy, restoreSystemProxy } from '../platform';
import { initLogger } from '../logger';

let proxyServer: ProxyServer | null = null;

export const startCommand = new Command('start')
  .description('Start the proxy server')
  .option('-p, --port <port>', 'Port to listen on', '3128')
  .option('-v, --verbose', 'Enable verbose logging', false)
  .option('--no-system-proxy', 'Do not set system proxy', false)
  .option('--log-level <level>', 'Log level (debug/info/warn/error)', 'info')
  .action(async (options) => {
    const spinner = ora('Starting mirros...').start();

    try {
      // 初始化日志
      const logDir = path.join(getConfigDir(), 'logs');
      if (!fs.existsSync(logDir)) {
        fs.mkdirSync(logDir, { recursive: true });
      }
      initLogger({
        level: options.logLevel as 'debug' | 'info' | 'warn' | 'error',
        file: path.join(logDir, 'mirros.log'),
        console: options.verbose,
      });

      // 确保配置目录存在
      ensureConfigDir();

      // 检查/生成 CA 证书
      spinner.text = 'Checking CA certificate...';
      ensureCACertificate();

      // 检查证书是否已信任
      const trusted = await isCertTrusted();
      if (!trusted) {
        spinner.warn();
        console.log(chalk.yellow('\nCA certificate is not trusted. HTTPS proxy may not work.'));
        console.log(chalk.gray('Run "mirros trust-cert" to install the certificate.\n'));
        spinner.start();
      }

      // 加载镜像规则
      spinner.text = 'Loading mirror rules...';
      const config = loadMirrorsConfig();
      const rewriteEngine = new RewriteEngine(config);

      // 创建代理服务器
      spinner.text = 'Starting proxy server...';
      const port = parseInt(options.port, 10);
      proxyServer = new ProxyServer(rewriteEngine, {
        port,
        verbose: options.verbose,
      });

      // 监听事件
      const statsFile = path.join(getConfigDir(), 'stats.json');
      const startTime = new Date().toISOString();

      // 初始化统计
      let stats = {
        total: 0,
        http: 0,
        https: 0,
        rewritten: 0,
        errors: 0,
        bytesIn: 0,
        bytesOut: 0,
        startTime,
      };

      // 加载已有统计
      if (fs.existsSync(statsFile)) {
        try {
          const saved = JSON.parse(fs.readFileSync(statsFile, 'utf-8'));
          stats = { ...saved, startTime };
        } catch {
          // ignore
        }
      }

      // 定期保存统计
      const statsInterval = setInterval(() => {
        const currentStats = proxyServer?.getStats();
        if (currentStats) {
          stats = {
            ...stats,
            total: stats.total + currentStats.total,
            http: stats.http + currentStats.http,
            https: stats.https + currentStats.https,
            rewritten: stats.rewritten + currentStats.rewritten,
            errors: stats.errors + currentStats.errors,
            bytesIn: stats.bytesIn + currentStats.bytesIn,
            bytesOut: stats.bytesOut + currentStats.bytesOut,
          };
          fs.writeFileSync(statsFile, JSON.stringify(stats, null, 2));
        }
      }, 5000);

      // 监听请求事件
      proxyServer.on('request', (data) => {
        if (options.verbose) {
          console.log(chalk.gray(`[${data.protocol.toUpperCase()}] ${data.method} ${data.url}`));
        }
      });

      proxyServer.on('response', (data) => {
        if (options.verbose) {
          const color = data.statusCode! < 400 ? chalk.green : chalk.red;
          console.log(color(`  -> ${data.statusCode} (${data.duration}ms)`));
        }
      });

      proxyServer.on('error', (error) => {
        console.error(chalk.red('[Error]'), error.message);
      });

      await proxyServer.start();

      // 设置系统代理
      if (!options.noSystemProxy) {
        spinner.text = 'Setting system proxy...';
        await setSystemProxy(port);
      }

      spinner.succeed(chalk.green('Mirros is running!'));
      console.log();
      console.log(chalk.gray('  Proxy server: ') + chalk.cyan(`http://127.0.0.1:${port}`));
      console.log(chalk.gray('  Rules loaded: ') + chalk.cyan(`${config.rules.length} rules`));
      console.log(chalk.gray('  Log file:     ') + chalk.cyan(path.join(logDir, 'mirros.log')));
      console.log();
      console.log(chalk.gray('Press Ctrl+C to stop.'));

      // 保持运行
      const shutdown = async () => {
        console.log();
        const stopSpinner = ora('Stopping mirros...').start();

        try {
          clearInterval(statsInterval);

          // 保存最终统计
          const finalStats = proxyServer?.getStats();
          if (finalStats) {
            stats = {
              ...stats,
              total: stats.total + finalStats.total,
              http: stats.http + finalStats.http,
              https: stats.https + finalStats.https,
              rewritten: stats.rewritten + finalStats.rewritten,
              errors: stats.errors + finalStats.errors,
              bytesIn: stats.bytesIn + finalStats.bytesIn,
              bytesOut: stats.bytesOut + finalStats.bytesOut,
            };
            fs.writeFileSync(statsFile, JSON.stringify(stats, null, 2));
          }

          if (proxyServer) {
            await proxyServer.stop();
          }

          // 恢复系统代理
          if (!options.noSystemProxy) {
            await restoreSystemProxy();
          }

          stopSpinner.succeed(chalk.green('Mirros stopped.'));
          process.exit(0);
        } catch (e) {
          stopSpinner.fail(chalk.red('Failed to stop gracefully.'));
          process.exit(1);
        }
      };

      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);

      // 保持进程运行
      process.stdin.resume();
    } catch (error) {
      spinner.fail(chalk.red('Failed to start mirros.'));
      console.error(error);
      process.exit(1);
    }
  });
