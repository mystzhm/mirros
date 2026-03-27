/**
 * CA 证书生成器
 */

import * as fs from 'fs';
import * as path from 'path';
import * as forge from 'node-forge';
import { v4 as uuidv4 } from 'uuid';
import { getCertDir, ensureConfigDir } from '../config';

const CA_CERT_FILE = 'mirros-ca-cert.pem';
const CA_KEY_FILE = 'mirros-ca-key.pem';
const CA_CERT_P12 = 'mirros-ca-cert.p12';

export interface CertPaths {
  cert: string;
  key: string;
  p12?: string;
}

/**
 * 生成 CA 证书
 */
export function generateCACertificate(): { cert: string; key: string } {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();

  cert.publicKey = keys.publicKey;
  cert.serialNumber = uuidv4().replace(/-/g, '');

  const now = new Date();
  cert.validity.notBefore = now;
  cert.validity.notAfter = new Date(now.getFullYear() + 10, now.getMonth(), now.getDate());

  const attrs: forge.pki.CertificateField[] = [
    { name: 'commonName', value: 'Mirros Proxy CA' },
    { name: 'countryName', value: 'CN' },
    { name: 'organizationName', value: 'Mirros' },
    { shortName: 'OU', value: 'Proxy Certificate Authority' },
  ];

  cert.setSubject(attrs);
  cert.setIssuer(attrs);

  // 设置为 CA 证书
  cert.setExtensions([
    { name: 'basicConstraints', cA: true, critical: true },
    { name: 'keyUsage', keyCertSign: true, cRLSign: true, critical: true },
    {
      name: 'extKeyUsage',
      serverAuth: true,
      clientAuth: true,
      codeSigning: true,
      emailProtection: true,
    },
    {
      name: 'subjectKeyIdentifier',
    },
  ]);

  // 自签名
  cert.sign(keys.privateKey, forge.md.sha256.create());

  const certPem = forge.pki.certificateToPem(cert);
  const keyPem = forge.pki.privateKeyToPem(keys.privateKey);

  return { cert: certPem, key: keyPem };
}

/**
 * 生成域名证书 (由 CA 签名)
 */
export function generateDomainCertificate(
  caCertPem: string,
  caKeyPem: string,
  hostname: string,
  sans: string[] = []
): { cert: string; key: string } {
  const caCert = forge.pki.certificateFromPem(caCertPem);
  const caKey = forge.pki.privateKeyFromPem(caKeyPem);

  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();

  cert.publicKey = keys.publicKey;
  cert.serialNumber = uuidv4().replace(/-/g, '');

  const now = new Date();
  cert.validity.notBefore = now;
  cert.validity.notAfter = new Date(now.getFullYear() + 1, now.getMonth(), now.getDate());

  const attrs: forge.pki.CertificateField[] = [
    { name: 'commonName', value: hostname },
    { name: 'organizationName', value: 'Mirros Proxy' },
  ];

  cert.setSubject(attrs);
  cert.setIssuer(caCert.subject.attributes);

  // SAN (Subject Alternative Names)
  const altNames: { type: number; value: string }[] = [
    { type: 2, value: hostname }, // DNS
  ];

  for (const san of sans) {
    if (san !== hostname) {
      altNames.push({ type: 2, value: san });
    }
  }

  cert.setExtensions([
    { name: 'basicConstraints', cA: false, critical: true },
    {
      name: 'keyUsage',
      digitalSignature: true,
      keyEncipherment: true,
      critical: true,
    },
    {
      name: 'extKeyUsage',
      serverAuth: true,
      clientAuth: true,
    },
    {
      name: 'subjectAltName',
      altNames,
    },
    {
      name: 'authorityKeyIdentifier',
      keyIdentifier: true,
    },
  ]);

  cert.sign(caKey, forge.md.sha256.create());

  const certPem = forge.pki.certificateToPem(cert);
  const keyPem = forge.pki.privateKeyToPem(keys.privateKey);

  return { cert: certPem, key: keyPem };
}

/**
 * 确保 CA 证书存在，不存在则生成
 */
export function ensureCACertificate(): CertPaths {
  ensureConfigDir();

  const certDir = getCertDir();
  const certPath = path.join(certDir, CA_CERT_FILE);
  const keyPath = path.join(certDir, CA_KEY_FILE);
  const p12Path = path.join(certDir, CA_CERT_P12);

  // 如果已存在，直接返回
  if (fs.existsSync(certPath) && fs.existsSync(keyPath)) {
    return { cert: certPath, key: keyPath, p12: p12Path };
  }

  // 生成新证书
  const { cert, key } = generateCACertificate();

  fs.writeFileSync(certPath, cert, { mode: 0o600 });
  fs.writeFileSync(keyPath, key, { mode: 0o600 });

  // 生成 P12 格式 (Windows 用)
  try {
    const caCert = forge.pki.certificateFromPem(cert);
    const caKey = forge.pki.privateKeyFromPem(key);
    const p12Asn1 = forge.pkcs12.toPkcs12Asn1(caKey, caCert, '', { friendlyName: 'Mirros Proxy CA' });
    const p12Der = forge.asn1.toDer(p12Asn1).getBytes();
    fs.writeFileSync(p12Path, Buffer.from(p12Der, 'binary'), { mode: 0o600 });
  } catch (e) {
    // P12 生成失败不影响主流程
    console.warn('Failed to generate P12 certificate:', e);
  }

  return { cert: certPath, key: keyPath, p12: p12Path };
}

/**
 * 获取 CA 证书内容
 */
export function getCACertificate(): { cert: string; key: string } | null {
  const certDir = getCertDir();
  const certPath = path.join(certDir, CA_CERT_FILE);
  const keyPath = path.join(certDir, CA_KEY_FILE);

  if (!fs.existsSync(certPath) || !fs.existsSync(keyPath)) {
    return null;
  }

  return {
    cert: fs.readFileSync(certPath, 'utf-8'),
    key: fs.readFileSync(keyPath, 'utf-8'),
  };
}

/**
 * 删除 CA 证书
 */
export function deleteCACertificate(): void {
  const certDir = getCertDir();
  const files = [CA_CERT_FILE, CA_KEY_FILE, CA_CERT_P12];

  for (const file of files) {
    const filePath = path.join(certDir, file);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  }
}
