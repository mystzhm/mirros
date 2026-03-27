/**
 * speedtest 命令 - 镜像源测速
 */

import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import {
  testSourceMirrors,
  testCategoryMirrors,
  testAllMirrors,
  getFastestMirror,
  getSupportedSources,
  getCategories,
  MIRROR_ENDPOINTS,
  SOURCE_CATEGORIES,
} from '../speedtest';

export const speedtestCommand = new Command('speedtest')
  .description('Test mirror source speeds')
  .option('-s, --source <source>', 'Test specific source (e.g., pypi.org, npm)')
  .option('-c, --category <category>', 'Test specific category (e.g., Python, Docker)')
  .option('-a, --all', 'Test all sources', false)
  .option('-f, --fastest', 'Show only fastest mirror', false)
  .option('-l, --list', 'List all supported sources', false)
  .action(async (options) => {
    // 列出支持的源
    if (options.list) {
      console.log();
      console.log(chalk.bold('Supported Mirror Sources'));
      console.log(chalk.gray('═'.repeat(60)));

      for (const [category, sources] of Object.entries(SOURCE_CATEGORIES)) {
        console.log();
        console.log(chalk.cyan(`[${category}]`));
        for (const source of sources) {
          const mirrors = MIRROR_ENDPOINTS[source] || [];
          console.log(`  ${source.padEnd(25)} ${chalk.gray(`(${mirrors.length} mirrors)`)}`);
        }
      }

      console.log();
      console.log(chalk.gray('Usage:'));
      console.log(chalk.gray('  mirros speedtest --source pypi.org'));
      console.log(chalk.gray('  mirros speedtest --category Python'));
      console.log(chalk.gray('  mirros speedtest --all'));
      return;
    }

    const spinner = ora('Testing mirror speeds...').start();

    try {
      if (options.source) {
        // 测试指定源
        const results = await testSourceMirrors(options.source);

        spinner.succeed(`Speed test completed for ${options.source}.`);
        console.log();
        console.log(chalk.bold(`Mirror Speed Test: ${options.source}`));
        console.log(chalk.gray('─'.repeat(50)));

        if (options.fastest) {
          const fastest = getFastestMirror(results);
          if (fastest) {
            console.log(chalk.green(`Fastest: ${fastest.name} (${fastest.url}) - ${fastest.latency}ms`));
          } else {
            console.log(chalk.red('No available mirrors found.'));
          }
        } else {
          for (const result of results) {
            const status = result.available ? '✓' : '✗';
            const latency = result.available ? `${result.latency}ms` : 'N/A';
            const color = result.available
              ? result.latency < 200
                ? chalk.green
                : result.latency < 500
                ? chalk.yellow
                : chalk.red
              : chalk.red;

            console.log(
              `${status} ${result.name.padEnd(20)} ${color(latency.padStart(8))}  ${chalk.gray(result.url)}`
            );
          }
        }
      } else if (options.category) {
        // 测试指定分类
        const results = await testCategoryMirrors(options.category);

        spinner.succeed(`Speed test completed for category: ${options.category}.`);
        console.log();
        console.log(chalk.bold(`Mirror Speed Test: ${options.category}`));
        console.log(chalk.gray('═'.repeat(60)));

        for (const [source, sourceResults] of Object.entries(results)) {
          console.log();
          console.log(chalk.cyan(`[${source}]`));

          if (options.fastest) {
            const fastest = getFastestMirror(sourceResults);
            if (fastest) {
              console.log(chalk.green(`  Fastest: ${fastest.name} - ${fastest.latency}ms`));
            } else {
              console.log(chalk.red('  No available mirrors'));
            }
          } else {
            for (const result of sourceResults.slice(0, 3)) {
              const status = result.available ? '✓' : '✗';
              const latency = result.available ? `${result.latency}ms` : 'N/A';
              const color = result.available
                ? result.latency < 200
                  ? chalk.green
                  : result.latency < 500
                  ? chalk.yellow
                  : chalk.red
                : chalk.red;

              console.log(`  ${status} ${result.name.padEnd(15)} ${color(latency.padStart(8))}`);
            }
          }
        }
      } else if (options.all) {
        // 测试所有源
        const allResults = await testAllMirrors();

        spinner.succeed('Speed test completed for all sources.');
        console.log();
        console.log(chalk.bold('Mirror Speed Test Results (All Sources)'));
        console.log(chalk.gray('═'.repeat(60)));

        for (const [category, sources] of Object.entries(SOURCE_CATEGORIES)) {
          console.log();
          console.log(chalk.cyan(`\n[${category}]`));

          for (const source of sources) {
            const results = allResults[source];
            if (!results || results.length === 0) continue;

            console.log(chalk.white(`  ${source}:`));

            if (options.fastest) {
              const fastest = getFastestMirror(results);
              if (fastest) {
                const color = fastest.latency < 200 ? chalk.green : fastest.latency < 500 ? chalk.yellow : chalk.red;
                console.log(color(`    Fastest: ${fastest.name} - ${fastest.latency}ms`));
              } else {
                console.log(chalk.red('    No available mirrors'));
              }
            } else {
              for (const result of results.slice(0, 2)) {
                const status = result.available ? '✓' : '✗';
                const latency = result.available ? `${result.latency}ms` : 'N/A';
                const color = result.available
                  ? result.latency < 200
                    ? chalk.green
                  : result.latency < 500
                    ? chalk.yellow
                    : chalk.red
                  : chalk.red;

                console.log(`    ${status} ${result.name.padEnd(12)} ${color(latency.padStart(8))}`);
              }
            }
          }
        }
      } else {
        // 默认：显示摘要
        spinner.text = 'Testing all sources (summary mode)...';
        const allResults = await testAllMirrors();

        spinner.succeed('Speed test completed.');
        console.log();
        console.log(chalk.bold('Mirror Speed Test Summary'));
        console.log(chalk.gray('═'.repeat(60)));

        // 按分类显示最快的镜像
        for (const [category, sources] of Object.entries(SOURCE_CATEGORIES)) {
          console.log();
          console.log(chalk.cyan(`[${category}]`));

          for (const source of sources) {
            const results = allResults[source];
            if (!results || results.length === 0) continue;

            const fastest = getFastestMirror(results);
            if (fastest) {
              const color = fastest.latency < 200 ? chalk.green : fastest.latency < 500 ? chalk.yellow : chalk.red;
              console.log(`  ${source.padEnd(25)} ${color(fastest.name.padEnd(12))} ${fastest.latency}ms`);
            } else {
              console.log(`  ${source.padEnd(25)} ${chalk.red('No available mirrors')}`);
            }
          }
        }

        console.log();
        console.log(chalk.gray('Run with --source <name> for detailed results'));
        console.log(chalk.gray('Run with --all --fastest for all fastest mirrors'));
        console.log(chalk.gray('Run with --list to see all supported sources'));
      }
    } catch (error: any) {
      spinner.fail('Speed test failed.');
      console.error(chalk.red(error.message));
    }
  });
