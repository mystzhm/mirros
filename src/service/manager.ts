/**
 * 系统服务管理
 * 支持 macOS launchd、Linux systemd、Windows Service
 */

import { exec } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

const execAsync = promisify(exec);

export interface ServiceOptions {
  name: string;
  displayName: string;
  description: string;
  program: string;
  args?: string[];
  cwd?: string;
  env?: Record<string, string>;
}

export interface ServiceStatus {
  installed: boolean;
  running: boolean;
  enabled: boolean;
  pid?: number;
  uptime?: number;
}

const SERVICE_NAME = 'mirros';

/**
 * 获取可执行文件路径
 */
function getExecutablePath(): string {
  // 开发模式：使用 node 运行
  const scriptPath = path.join(__dirname, '..', 'cli', 'index.js');
  return scriptPath;
}

/**
 * 安装系统服务
 */
export async function installService(): Promise<{ success: boolean; message: string }> {
  const platform = os.platform();

  const options: ServiceOptions = {
    name: SERVICE_NAME,
    displayName: 'Mirros Proxy',
    description: 'Development package source mirror accelerator',
    program: process.execPath,
    args: [getExecutablePath(), 'start', '--no-system-proxy'],
    cwd: process.cwd(),
  };

  if (platform === 'darwin') {
    return installLaunchdService(options);
  } else if (platform === 'linux') {
    return installSystemdService(options);
  } else if (platform === 'win32') {
    return installWindowsService(options);
  }

  return { success: false, message: `Unsupported platform: ${platform}` };
}

/**
 * 卸载系统服务
 */
export async function uninstallService(): Promise<{ success: boolean; message: string }> {
  const platform = os.platform();

  if (platform === 'darwin') {
    return uninstallLaunchdService();
  } else if (platform === 'linux') {
    return uninstallSystemdService();
  } else if (platform === 'win32') {
    return uninstallWindowsService();
  }

  return { success: false, message: `Unsupported platform: ${platform}` };
}

/**
 * 启动服务
 */
export async function startService(): Promise<{ success: boolean; message: string }> {
  const platform = os.platform();

  try {
    if (platform === 'darwin') {
      await execAsync(`launchctl start com.mirros.proxy`);
    } else if (platform === 'linux') {
      await execAsync(`systemctl start mirros`);
    } else if (platform === 'win32') {
      await execAsync(`net start mirros`);
    }
    return { success: true, message: 'Service started' };
  } catch (error: any) {
    return { success: false, message: error.message };
  }
}

/**
 * 停止服务
 */
export async function stopService(): Promise<{ success: boolean; message: string }> {
  const platform = os.platform();

  try {
    if (platform === 'darwin') {
      await execAsync(`launchctl stop com.mirros.proxy`);
    } else if (platform === 'linux') {
      await execAsync(`systemctl stop mirros`);
    } else if (platform === 'win32') {
      await execAsync(`net stop mirros`);
    }
    return { success: true, message: 'Service stopped' };
  } catch (error: any) {
    return { success: false, message: error.message };
  }
}

/**
 * 获取服务状态
 */
export async function getServiceStatus(): Promise<ServiceStatus> {
  const platform = os.platform();

  if (platform === 'darwin') {
    return getLaunchdStatus();
  } else if (platform === 'linux') {
    return getSystemdStatus();
  } else if (platform === 'win32') {
    return getWindowsStatus();
  }

  return { installed: false, running: false, enabled: false };
}

// ============== macOS launchd ==============

const LAUNCHD_PLIST = '/Library/LaunchDaemons/com.mirros.proxy.plist';

async function installLaunchdService(options: ServiceOptions): Promise<{ success: boolean; message: string }> {
  const plistContent = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>com.mirros.proxy</string>
    <key>ProgramArguments</key>
    <array>
        <string>${options.program}</string>
        ${options.args?.map(a => `<string>${a}</string>`).join('\n        ') || ''}
    </array>
    <key>RunAtLoad</key>
    <true/>
    <key>KeepAlive</key>
    <true/>
    <key>StandardOutPath</key>
    <string>/tmp/mirros.log</string>
    <key>StandardErrorPath</key>
    <string>/tmp/mirros.error.log</string>
    <key>WorkingDirectory</key>
    <string>${options.cwd || '/'}</string>
</dict>
</plist>`;

  try {
    // 写入 plist 文件 (需要 sudo)
    fs.writeFileSync('/tmp/com.mirros.proxy.plist', plistContent);
    await execAsync(`sudo mv /tmp/com.mirros.proxy.plist ${LAUNCHD_PLIST}`);
    await execAsync(`sudo chown root:wheel ${LAUNCHD_PLIST}`);
    await execAsync(`sudo launchctl load ${LAUNCHD_PLIST}`);

    return { success: true, message: 'Service installed. Run "mirros service start" to start.' };
  } catch (error: any) {
    return {
      success: false,
      message: `Failed to install service. Please run with sudo:\n  sudo mirros service install`,
    };
  }
}

async function uninstallLaunchdService(): Promise<{ success: boolean; message: string }> {
  try {
    await execAsync(`sudo launchctl unload ${LAUNCHD_PLIST} 2>/dev/null || true`);
    await execAsync(`sudo rm -f ${LAUNCHD_PLIST}`);
    return { success: true, message: 'Service uninstalled' };
  } catch (error: any) {
    return { success: false, message: error.message };
  }
}

async function getLaunchdStatus(): Promise<ServiceStatus> {
  try {
    const { stdout } = await execAsync(`launchctl list com.mirros.proxy 2>/dev/null`);
    const running = stdout.includes('com.mirros.proxy');

    const installed = fs.existsSync(LAUNCHD_PLIST);

    return {
      installed,
      running,
      enabled: installed,
    };
  } catch {
    return { installed: false, running: false, enabled: false };
  }
}

// ============== Linux systemd ==============

const SYSTEMD_SERVICE = '/etc/systemd/system/mirros.service';

async function installSystemdService(options: ServiceOptions): Promise<{ success: boolean; message: string }> {
  const serviceContent = `[Unit]
Description=${options.displayName}
After=network.target

[Service]
Type=simple
ExecStart=${options.program} ${options.args?.join(' ') || ''}
WorkingDirectory=${options.cwd || '/'}
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
`;

  try {
    fs.writeFileSync('/tmp/mirros.service', serviceContent);
    await execAsync(`sudo mv /tmp/mirros.service ${SYSTEMD_SERVICE}`);
    await execAsync(`sudo systemctl daemon-reload`);
    await execAsync(`sudo systemctl enable mirros`);

    return { success: true, message: 'Service installed. Run "mirros service start" to start.' };
  } catch (error: any) {
    return {
      success: false,
      message: `Failed to install service. Please run with sudo:\n  sudo mirros service install`,
    };
  }
}

async function uninstallSystemdService(): Promise<{ success: boolean; message: string }> {
  try {
    await execAsync(`sudo systemctl stop mirros 2>/dev/null || true`);
    await execAsync(`sudo systemctl disable mirros 2>/dev/null || true`);
    await execAsync(`sudo rm -f ${SYSTEMD_SERVICE}`);
    await execAsync(`sudo systemctl daemon-reload`);
    return { success: true, message: 'Service uninstalled' };
  } catch (error: any) {
    return { success: false, message: error.message };
  }
}

async function getSystemdStatus(): Promise<ServiceStatus> {
  try {
    const { stdout } = await execAsync(`systemctl is-active mirros 2>/dev/null`);
    const running = stdout.trim() === 'active';

    const { stdout: enabledOut } = await execAsync(`systemctl is-enabled mirros 2>/dev/null`);
    const enabled = enabledOut.trim() === 'enabled';

    return {
      installed: fs.existsSync(SYSTEMD_SERVICE),
      running,
      enabled,
    };
  } catch {
    return { installed: false, running: false, enabled: false };
  }
}

// ============== Windows Service ==============

async function installWindowsService(options: ServiceOptions): Promise<{ success: boolean; message: string }> {
  // Windows 需要使用第三方工具如 NSSM 或 winsw
  // 这里提供一个简单的实现，使用 sc 命令
  try {
    const cmd = `sc create mirros binPath= "${options.program} ${options.args?.join(' ') || ''}" start= auto DisplayName= "${options.displayName}"`;
    await execAsync(cmd);
    return { success: true, message: 'Service installed. Run "mirros service start" to start.' };
  } catch (error: any) {
    return {
      success: false,
      message: `Failed to install service. Please run as Administrator.`,
    };
  }
}

async function uninstallWindowsService(): Promise<{ success: boolean; message: string }> {
  try {
    await execAsync(`sc stop mirros 2>nul || true`);
    await execAsync(`sc delete mirros`);
    return { success: true, message: 'Service uninstalled' };
  } catch (error: any) {
    return { success: false, message: error.message };
  }
}

async function getWindowsStatus(): Promise<ServiceStatus> {
  try {
    const { stdout } = await execAsync(`sc query mirros`);
    const running = stdout.includes('RUNNING');
    const installed = stdout.includes('SERVICE_NAME');

    return {
      installed,
      running,
      enabled: true, // Windows 服务默认开机启动
    };
  } catch {
    return { installed: false, running: false, enabled: false };
  }
}
