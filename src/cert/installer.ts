/**
 * 跨平台证书安装器
 */

import { exec } from 'child_process';
import { promisify } from 'util';
import * as path from 'path';
import * as os from 'os';
import { getCertDir } from '../config';

const execAsync = promisify(exec);

const CA_CERT_FILE = 'mirros-ca-cert.pem';
const CA_CERT_P12 = 'mirros-ca-cert.p12';

/**
 * 检查证书是否已被信任
 */
export async function isCertTrusted(): Promise<boolean> {
  const platform = os.platform();

  try {
    if (platform === 'darwin') {
      const { stdout } = await execAsync(
        'security find-certificate -c "Mirros Proxy CA" /Library/Keychains/System.keychain 2>/dev/null'
      );
      return stdout.includes('Mirros Proxy CA');
    } else if (platform === 'win32') {
      const { stdout } = await execAsync(
        'certutil -store Root "Mirros Proxy CA"'
      );
      return stdout.includes('Mirros Proxy CA');
    } else if (platform === 'linux') {
      // 检查 /usr/local/share/ca-certificates/
      const { stdout } = await execAsync(
        'ls /usr/local/share/ca-certificates/ 2>/dev/null | grep mirros'
      );
      return stdout.includes('mirros');
    }
  } catch {
    return false;
  }

  return false;
}

/**
 * 安装 CA 证书到系统信任存储
 */
export async function installCertificate(): Promise<{ success: boolean; message: string }> {
  const platform = os.platform();
  const certDir = getCertDir();

  if (platform === 'darwin') {
    return installMacOS(certDir);
  } else if (platform === 'win32') {
    return installWindows(certDir);
  } else if (platform === 'linux') {
    return installLinux(certDir);
  } else {
    return {
      success: false,
      message: `Unsupported platform: ${platform}`,
    };
  }
}

/**
 * macOS 安装证书
 */
async function installMacOS(certDir: string): Promise<{ success: boolean; message: string }> {
  const certPath = path.join(certDir, CA_CERT_FILE);

  try {
    // 先尝试添加到用户钥匙串
    await execAsync(
      `security add-trusted-cert -r trustRoot -k ~/Library/Keychains/login.keychain-db "${certPath}"`
    );
    return { success: true, message: 'Certificate installed to user keychain successfully' };
  } catch (error) {
    // 如果用户钥匙串失败，尝试系统钥匙串 (需要 sudo)
    try {
      const message = `
Failed to install to user keychain. Please run the following command with sudo:

  sudo security add-trusted-cert -r trustRoot -k /Library/Keychains/System.keychain "${certPath}"

Or run: mirros trust-cert
      `.trim();
      return { success: false, message };
    } catch (e) {
      return { success: false, message: `Failed to install certificate: ${e}` };
    }
  }
}

/**
 * Windows 安装证书
 */
async function installWindows(certDir: string): Promise<{ success: boolean; message: string }> {
  const certPath = path.join(certDir, CA_CERT_FILE);

  try {
    // 使用 certutil 安装到受信任的根证书颁发机构
    await execAsync(`certutil -addstore -user Root "${certPath}"`);
    return { success: true, message: 'Certificate installed successfully' };
  } catch (error) {
    // 可能需要管理员权限
    return {
      success: false,
      message: `Failed to install certificate. Please run as Administrator:\n  certutil -addstore Root "${certPath}"`,
    };
  }
}

/**
 * Linux 安装证书
 */
async function installLinux(certDir: string): Promise<{ success: boolean; message: string }> {
  const certPath = path.join(certDir, CA_CERT_FILE);
  const targetPath = '/usr/local/share/ca-certificates/mirros-ca.crt';

  try {
    // 复制证书到系统目录
    await execAsync(`sudo cp "${certPath}" "${targetPath}"`);
    // 更新证书存储
    await execAsync('sudo update-ca-certificates');
    return { success: true, message: 'Certificate installed successfully' };
  } catch (error) {
    return {
      success: false,
      message: `Failed to install certificate. Please run:\n  sudo cp "${certPath}" ${targetPath}\n  sudo update-ca-certificates`,
    };
  }
}

/**
 * 卸载 CA 证书
 */
export async function uninstallCertificate(): Promise<{ success: boolean; message: string }> {
  const platform = os.platform();

  if (platform === 'darwin') {
    try {
      await execAsync(
        'security delete-certificate -c "Mirros Proxy CA" /Library/Keychains/System.keychain 2>/dev/null || ' +
        'security delete-certificate -c "Mirros Proxy CA" ~/Library/Keychains/login.keychain-db 2>/dev/null'
      );
      return { success: true, message: 'Certificate removed successfully' };
    } catch {
      return { success: true, message: 'Certificate not found or already removed' };
    }
  } else if (platform === 'win32') {
    try {
      await execAsync('certutil -delstore -user Root "Mirros Proxy CA"');
      return { success: true, message: 'Certificate removed successfully' };
    } catch {
      return { success: true, message: 'Certificate not found or already removed' };
    }
  } else if (platform === 'linux') {
    try {
      await execAsync('sudo rm -f /usr/local/share/ca-certificates/mirros-ca.crt');
      await execAsync('sudo update-ca-certificates --fresh');
      return { success: true, message: 'Certificate removed successfully' };
    } catch {
      return {
        success: false,
        message: 'Please run:\n  sudo rm -f /usr/local/share/ca-certificates/mirros-ca.crt\n  sudo update-ca-certificates --fresh',
      };
    }
  }

  return { success: false, message: `Unsupported platform: ${platform}` };
}
