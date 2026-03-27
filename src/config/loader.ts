/**
 * 配置加载器
 */

import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { parse as parseYaml } from 'yaml';
import type { MirrosConfig } from '../types';

export type { MirrosConfig } from '../types';

const CONFIG_DIR = '.mirros';
const CONFIG_FILE = 'config.yaml';
const MIRRORS_FILE = 'mirrors.yaml';

export function getConfigDir(): string {
  return path.join(os.homedir(), CONFIG_DIR);
}

export function getCertDir(): string {
  return path.join(getConfigDir(), 'certs');
}

export function getConfigPath(): string {
  return path.join(getConfigDir(), CONFIG_FILE);
}

export function ensureConfigDir(): void {
  const configDir = getConfigDir();
  const certDir = getCertDir();

  if (!fs.existsSync(configDir)) {
    fs.mkdirSync(configDir, { recursive: true });
  }

  if (!fs.existsSync(certDir)) {
    fs.mkdirSync(certDir, { recursive: true });
  }
}

export function loadMirrorsConfig(): MirrosConfig {
  // 优先使用用户配置
  const userConfigPath = path.join(getConfigDir(), MIRRORS_FILE);
  const defaultConfigPath = path.join(__dirname, '..', '..', 'config', MIRRORS_FILE);

  const configPath = fs.existsSync(userConfigPath) ? userConfigPath : defaultConfigPath;

  if (!fs.existsSync(configPath)) {
    throw new Error(`Mirror rules config not found: ${configPath}`);
  }

  const content = fs.readFileSync(configPath, 'utf-8');
  return parseYaml(content) as MirrosConfig;
}

export function loadUserConfig(): Record<string, unknown> | null {
  const configPath = getConfigPath();

  if (!fs.existsSync(configPath)) {
    return null;
  }

  const content = fs.readFileSync(configPath, 'utf-8');
  return parseYaml(content) as Record<string, unknown>;
}

export function saveUserConfig(config: Record<string, unknown>): void {
  ensureConfigDir();
  const configPath = getConfigPath();
  // 简单的 YAML 序列化
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf-8');
}
