/**
 * dns 命令 - DNS 测试和配置
 */

import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import { testDNSSpeed, DNS_SERVERS, clearCache, getCacheSize } from '../dns';

export const dnsCommand = new Command('dns')
  .description('DNS utilities')
  .option('-t, --test', 'Test DNS server speeds', false)
  .option('-c, --clear-cache', 'Clear DNS cache', false)
  .option('--cache-size', 'Show DNS cache size', false)
  .option('-h, --hostname <hostname>', 'Hostname to test', 'www.google.com')
  .action(async (options) => {
    if (options.clearCache) {
      clearCache();
      console.log(chalk.green('DNS cache cleared.'));
      return;
    }

    if (options.cacheSize) {
      console.log(`DNS cache size: ${getCacheSize()} entries`);
      return;
    }

    if (options.test) {
      const spinner = ora('Testing DNS servers...').start();

      try {
        const results = await testDNSSpeed(options.hostname);

        spinner.succeed('DNS speed test completed.');
        console.log();
        console.log(chalk.bold('DNS Server Speed Test'));
        console.log(chalk.gray('─'.repeat(50)));
        console.log(chalk.gray(`Test hostname: ${options.hostname}`));
        console.log();

        for (const result of results) {
          const server = DNS_SERVERS.find(s => s.name === result.server);
          const type = server?.type || 'system';
          const color = result.duration < 100 ? chalk.green : result.duration < 300 ? chalk.yellow : chalk.red;

          console.log(
            color(`  ${result.server.padEnd(15)} ${result.duration.toString().padStart(5)}ms `) +
            chalk.gray(`(${type})`)
          );
        }

        console.log();
        console.log(chalk.gray('Recommendation: Use the fastest server for your network.'));
      } catch (error) {
        spinner.fail('DNS speed test failed.');
        console.error(error);
      }
      return;
    }

    // 默认显示帮助
    dnsCommand.help();
  });
