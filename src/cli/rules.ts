/**
 * rules 命令 - 查看镜像规则
 */

import { Command } from 'commander';
import chalk from 'chalk';
import { loadMirrorsConfig } from '../config';

export const rulesCommand = new Command('rules')
  .description('List all mirror rules')
  .option('-e, --enabled', 'Show only enabled rules', false)
  .action((options) => {
    try {
      const config = loadMirrorsConfig();
      const rules = options.enabled
        ? config.rules.filter((r) => r.enabled !== false)
        : config.rules;

      console.log();
      console.log(chalk.bold(`Mirror Rules (${rules.length})`));
      console.log(chalk.gray('─'.repeat(60)));

      for (const rule of rules) {
        const status = rule.enabled !== false ? chalk.green('✓') : chalk.gray('○');
        console.log(`${status} ${chalk.cyan(rule.name)}`);
        console.log(chalk.gray(`  Domain: ${rule.match.domain}`));
        if (rule.match.path_prefix) {
          console.log(chalk.gray(`  Path prefix: ${rule.match.path_prefix}`));
        }
        if (rule.match.path_pattern) {
          console.log(chalk.gray(`  Path pattern: ${rule.match.path_pattern}`));
        }
        console.log(chalk.gray(`  Action: ${rule.action.type}`));
        if (rule.action.target) {
          console.log(chalk.gray(`  Target: ${rule.action.target}`));
        }
        if (rule.action.prefix) {
          console.log(chalk.gray(`  Prefix: ${rule.action.prefix}`));
        }
        console.log();
      }

      console.log(chalk.gray(`Whitelist domains: ${config.whitelist.length}`));
    } catch (error) {
      console.error(chalk.red('Failed to load rules.'));
      console.error(error);
      process.exit(1);
    }
  });
