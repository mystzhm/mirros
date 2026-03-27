/**
 * 跨平台系统代理设置
 */

import { exec } from 'child_process';
import { promisify } from 'util';
import * as os from 'os';
import { SystemProxyState } from '../types';

const execAsync = promisify(exec);

/**
 * 设置系统代理
 */
export async function setSystemProxy(port: number): Promise<SystemProxyState> {
  const platform = os.platform();
  const proxyAddr = `127.0.0.1:${port}`;

  // 先获取当前设置
  const originalConfig = await getSystemProxyState();

  if (platform === 'darwin') {
    await setMacOSProxy(port);
  } else if (platform === 'win32') {
    await setWindowsProxy(port);
  } else if (platform === 'linux') {
    await setLinuxProxy(port);
  } else {
    throw new Error(`Unsupported platform: ${platform}`);
  }

  return {
    enabled: true,
    httpProxy: proxyAddr,
    httpsProxy: proxyAddr,
    originalConfig: originalConfig.originalConfig,
  };
}

/**
 * 恢复系统代理设置
 */
export async function restoreSystemProxy(originalConfig?: SystemProxyState['originalConfig']): Promise<void> {
  const platform = os.platform();

  if (platform === 'darwin') {
    await restoreMacOSProxy();
  } else if (platform === 'win32') {
    await restoreWindowsProxy();
  } else if (platform === 'linux') {
    await restoreLinuxProxy();
  }
}

/**
 * 获取当前系统代理状态
 */
export async function getSystemProxyState(): Promise<SystemProxyState> {
  const platform = os.platform();

  if (platform === 'darwin') {
    return getMacOSProxyState();
  } else if (platform === 'win32') {
    return getWindowsProxyState();
  } else if (platform === 'linux') {
    return getLinuxProxyState();
  }

  return { enabled: false };
}

// ============== macOS ==============

async function setMacOSProxy(port: number): Promise<void> {
  // 获取所有网络服务
  const { stdout } = await execAsync('networksetup -listallnetworkservices');
  const services = stdout
    .split('\n')
    .slice(1) // 跳过标题行
    .filter((s) => s.trim() && !s.startsWith('*'));

  for (const service of services) {
    const serviceName = service.trim();
    try {
      // 设置 HTTP 代理
      await execAsync(`networksetup -setwebproxy "${serviceName}" 127.0.0.1 ${port}`);
      await execAsync(`networksetup -setwebproxystate "${serviceName}" on`);

      // 设置 HTTPS 代理
      await execAsync(`networksetup -setsecurewebproxy "${serviceName}" 127.0.0.1 ${port}`);
      await execAsync(`networksetup -setsecurewebproxystate "${serviceName}" on`);
    } catch (e) {
      console.warn(`Failed to set proxy for "${serviceName}":`, e);
    }
  }
}

async function restoreMacOSProxy(): Promise<void> {
  const { stdout } = await execAsync('networksetup -listallnetworkservices');
  const services = stdout
    .split('\n')
    .slice(1)
    .filter((s) => s.trim() && !s.startsWith('*'));

  for (const service of services) {
    const serviceName = service.trim();
    try {
      await execAsync(`networksetup -setwebproxystate "${serviceName}" off`);
      await execAsync(`networksetup -setsecurewebproxystate "${serviceName}" off`);
    } catch (e) {
      console.warn(`Failed to disable proxy for "${serviceName}":`, e);
    }
  }
}

async function getMacOSProxyState(): Promise<SystemProxyState> {
  try {
    const { stdout } = await execAsync('networksetup -getwebproxy Wi-Fi');
    const enabled = stdout.includes('Enabled: Yes');
    const match = stdout.match(/Server: (.+)\nPort: (\d+)/);
    if (enabled && match) {
      return {
        enabled: true,
        httpProxy: `${match[1]}:${match[2]}`,
        httpsProxy: `${match[1]}:${match[2]}`,
      };
    }
  } catch {
    // ignore
  }
  return { enabled: false };
}

// ============== Windows ==============

async function setWindowsProxy(port: number): Promise<void> {
  const proxyAddr = `127.0.0.1:${port}`;
  await execAsync(
    `reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings" /v ProxyEnable /t REG_DWORD /d 1 /f`
  );
  await execAsync(
    `reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings" /v ProxyServer /t REG_SZ /d "${proxyAddr}" /f`
  );
}

async function restoreWindowsProxy(): Promise<void> {
  await execAsync(
    `reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings" /v ProxyEnable /t REG_DWORD /d 0 /f`
  );
}

async function getWindowsProxyState(): Promise<SystemProxyState> {
  try {
    const { stdout: enableOut } = await execAsync(
      `reg query "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings" /v ProxyEnable`
    );
    const enabled = enableOut.includes('0x1');

    if (enabled) {
      const { stdout: serverOut } = await execAsync(
        `reg query "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings" /v ProxyServer`
      );
      const match = serverOut.match(/ProxyServer\s+REG_SZ\s+(.+)/);
      if (match) {
        return {
          enabled: true,
          httpProxy: match[1].trim(),
          httpsProxy: match[1].trim(),
        };
      }
    }
  } catch {
    // ignore
  }
  return { enabled: false };
}

// ============== Linux ==============

async function setLinuxProxy(port: number): Promise<void> {
  const proxyAddr = `http://127.0.0.1:${port}`;

  // 设置环境变量 (当前进程)
  process.env.http_proxy = proxyAddr;
  process.env.https_proxy = proxyAddr;
  process.env.HTTP_PROXY = proxyAddr;
  process.env.HTTPS_PROXY = proxyAddr;

  // 尝试设置 GNOME 代理
  try {
    await execAsync(`gsettings set org.gnome.system.proxy mode 'manual'`);
    await execAsync(`gsettings set org.gnome.system.proxy.http host '127.0.0.1'`);
    await execAsync(`gsettings set org.gnome.system.proxy.http port ${port}`);
    await execAsync(`gsettings set org.gnome.system.proxy.https host '127.0.0.1'`);
    await execAsync(`gsettings set org.gnome.system.proxy.https port ${port}`);
  } catch {
    // GNOME 不可用时忽略
  }
}

async function restoreLinuxProxy(): Promise<void> {
  delete process.env.http_proxy;
  delete process.env.https_proxy;
  delete process.env.HTTP_PROXY;
  delete process.env.HTTPS_PROXY;

  try {
    await execAsync(`gsettings set org.gnome.system.proxy mode 'none'`);
  } catch {
    // ignore
  }
}

async function getLinuxProxyState(): Promise<SystemProxyState> {
  const httpProxy = process.env.http_proxy || process.env.HTTP_PROXY;
  const httpsProxy = process.env.https_proxy || process.env.HTTPS_PROXY;

  if (httpProxy || httpsProxy) {
    return {
      enabled: true,
      httpProxy,
      httpsProxy,
    };
  }

  try {
    const { stdout } = await execAsync(`gsettings get org.gnome.system.proxy mode`);
    if (stdout.trim() === "'manual'") {
      const { stdout: hostOut } = await execAsync(`gsettings get org.gnome.system.proxy.http host`);
      const { stdout: portOut } = await execAsync(`gsettings get org.gnome.system.proxy.http port`);
      const host = hostOut.trim().replace(/'/g, '');
      const port = portOut.trim();
      return {
        enabled: true,
        httpProxy: `http://${host}:${port}`,
        httpsProxy: `http://${host}:${port}`,
      };
    }
  } catch {
    // ignore
  }

  return { enabled: false };
}
