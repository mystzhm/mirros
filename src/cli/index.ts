#!/usr/bin/env node

/**
 * Mirros CLI 入口
 */

import { Command } from 'commander';
import { startCommand } from './start';
import { stopCommand } from './stop';
import { statusCommand } from './status';
import { trustCertCommand } from './trust-cert';
import { untrustCertCommand } from './untrust-cert';
import { rulesCommand } from './rules';
import { statsCommand } from './stats';
import { dnsCommand } from './dns';
import { serviceCommand } from './service';
import { speedtestCommand } from './speedtest';
import { dashboardCommand } from './dashboard';

const program = new Command();

program
  .name('mirros')
  .description('A cross-platform tool to accelerate access to development package sources in China')
  .version('0.1.0');

// 添加命令
program.addCommand(startCommand);
program.addCommand(stopCommand);
program.addCommand(statusCommand);
program.addCommand(trustCertCommand);
program.addCommand(untrustCertCommand);
program.addCommand(rulesCommand);
program.addCommand(statsCommand);
program.addCommand(dnsCommand);
program.addCommand(serviceCommand);
program.addCommand(speedtestCommand);
program.addCommand(dashboardCommand);

// 错误处理
program.exitOverride((error) => {
  if (error.code === 'commander.help' || error.code === 'commander.version') {
    process.exit(0);
  }
  process.exit(1);
});

// 运行
program.parse(process.argv);
