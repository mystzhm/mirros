# Mirros 项目总结

## 项目概述

**Mirros** 是一个跨平台的开发源镜像加速工具，通过本地代理自动将官方源请求重定向到国内镜像，无需修改用户原始下载链接。

## 技术方案

### 核心架构

```
用户应用 (pip/npm/docker等)
        ↓
  系统代理设置
        ↓
  Mirros 本地代理 (127.0.0.1:3128)
    ├── MITM 解密 HTTPS
    ├── URL 匹配和重写
    └── DNS 优选
        ↓
  国内镜像源 / 官方源
```

### 技术栈

- **语言**: TypeScript + Node.js
- **代理**: 原生 HTTP/HTTPS 代理服务器
- **证书**: node-forge 生成和管理 CA 证书
- **DNS**: 支持 DoH (DNS over HTTPS)
- **CLI**: Commander.js
- **配置**: YAML

## 项目结构

```
mirros/
├── src/
│   ├── api/           # HTTP API 服务 (port 38080)
│   ├── cert/          # CA 证书生成和安装
│   ├── cli/           # CLI 命令 (10+ 命令)
│   ├── config/        # 配置加载和热更新
│   ├── dns/           # DNS 优选模块
│   ├── logger/        # 日志系统
│   ├── platform/      # 跨平台系统代理设置
│   ├── proxy/         # HTTP/HTTPS 代理服务器
│   ├── rewrite/       # URL 重写引擎
│   ├── service/       # 系统服务管理
│   ├── speedtest/     # 镜像测速
│   └── types/         # TypeScript 类型定义
├── config/
│   └── mirrors.yaml   # 默认镜像规则 (68条)
└── dist/              # 编译输出
```

## 已实现功能

### 1. 核心功能

| 功能 | 描述 | 文件 |
|------|------|------|
| HTTP 代理 | 基础 HTTP 请求代理 | `src/proxy/server.ts` |
| HTTPS MITM | 中间人代理解密 HTTPS | `src/proxy/server.ts` |
| URL 重写引擎 | 规则匹配和镜像映射 | `src/rewrite/engine.ts` |
| CA 证书管理 | 证书生成和跨平台安装 | `src/cert/` |
| 系统代理设置 | macOS/Windows/Linux | `src/platform/proxy.ts` |

### 2. 增强功能

| 功能 | 描述 | 文件 |
|------|------|------|
| 日志系统 | 结构化日志，文件输出 | `src/logger/` |
| DNS 优选 | DoH 支持，解决 DNS 污染 | `src/dns/` |
| 请求统计 | 请求数、流量、重写率 | `src/proxy/server.ts` |
| 配置热更新 | 监听配置变化自动重载 | `src/config/watcher.ts` |

### 3. 高级功能

| 功能 | 描述 | 文件 |
|------|------|------|
| 镜像测速 | 测试镜像源响应速度 | `src/speedtest/` |
| 系统服务 | launchd/systemd/Windows Service | `src/service/` |
| HTTP API | REST API 接口 | `src/api/` |
| Web Dashboard | 可视化管理界面 | `src/api/server.ts` |

## CLI 命令

```bash
mirros start              # 启动代理服务
mirros stop               # 停止服务
mirros status             # 查看状态
mirros trust-cert         # 安装 CA 证书
mirros untrust-cert       # 卸载证书
mirros rules              # 查看镜像规则
mirros stats              # 查看请求统计
mirros dns --test         # DNS 速度测试
mirros speedtest          # 镜像测速
mirros speedtest --list   # 列出支持的源
mirros speedtest --all    # 测试所有源
mirros service install    # 安装系统服务
mirros dashboard          # 启动 Web Dashboard
```

## 支持的镜像源

### 总计: 68 条规则, 16 个分类, 50+ 镜像服务器

| 分类 | 源 | 镜像数量 |
|------|-----|---------|
| **Python** | PyPI, Anaconda | 8 |
| **Node.js** | NPM, Node.js, Yarn, Electron | 10 |
| **Java** | Maven Central, Gradle | 5 |
| **Go** | Go Modules | 4 |
| **Rust** | crates.io, Rustup | 6 |
| **Ruby** | RubyGems | 2 |
| **PHP** | Packagist | 3 |
| **Docker** | Docker Hub, GCR, GHCR, Quay, K8s | 12 |
| **GitHub** | Releases, Raw, Archive, Codeload | 6 |
| **AI/ML** | HuggingFace | 2 |
| **Linux** | Alpine, Ubuntu, Debian | 10 |
| **Flutter** | Flutter SDK, Pub.dev | 4 |
| **Android** | Android SDK, Google Maven | 2 |
| **Database** | Redis, MySQL, PostgreSQL, MongoDB | 4 |
| **Kubernetes** | K8s, Helm, Minikube | 3 |
| **IDE** | VSCode, JetBrains | 2 |

## HTTP API 端点

| 端点 | 方法 | 描述 |
|------|------|------|
| `/api/health` | GET | 健康检查 |
| `/api/status` | GET | 代理状态 |
| `/api/stats` | GET | 请求统计 |
| `/api/rules` | GET | 获取规则列表 |
| `/api/rules/reload` | POST | 重新加载规则 |
| `/api/speedtest` | GET | 执行测速 |
| `/api/sources` | GET | 获取支持的源 |
| `/api/categories` | GET | 获取源分类 |
| `/api/logs` | GET | 获取日志 |
| `/api/config` | GET/POST | 配置管理 |
| `/api/cert/status` | GET | 证书状态 |

## Web Dashboard

访问 `http://127.0.0.1:38080/` 提供：

- 📊 实时状态监控（请求统计、流量）
- ⚡ 镜像测速可视化
- 📋 规则列表和管理
- 🔧 配置编辑
- 📝 日志查看
- 🔔 证书状态

## 配置文件

位于 `~/.mirros/` 目录：

```
~/.mirros/
├── config.yaml      # 用户配置
├── mirrors.yaml     # 自定义镜像规则
├── certs/           # CA 证书存储
│   ├── mirros-ca-cert.pem
│   ├── mirros-ca-key.pem
│   └── mirros-ca-cert.p12
├── logs/            # 日志文件
│   └── mirros.log
└── stats.json       # 请求统计
```

## 规则类型

| 类型 | 描述 | 示例 |
|------|------|------|
| `domain_replace` | 替换域名 | pypi.org → pypi.tuna.tsinghua.edu.cn |
| `prefix_proxy` | 添加前缀 URL | github.com → ghproxy.com/https://github.com |
| `regex_rewrite` | 正则替换 | 复杂 URL 转换 |

## 项目统计

| 指标 | 数值 |
|------|------|
| 源代码文件 | 35 个 |
| CLI 命令 | 12 个 |
| 镜像规则 | 68 条 |
| 支持的源分类 | 16 类 |
| 镜像服务器 | 50+ |
| HTTP API 端点 | 11 个 |

## 使用示例

```bash
# 安装依赖
npm install

# 构建
npm run build

# 安装 CA 证书 (首次使用)
node dist/cli/index.js trust-cert

# 启动代理
node dist/cli/index.js start

# 测试镜像速度
node dist/cli/index.js speedtest --category Python

# 启动 Dashboard
node dist/cli/index.js dashboard
```

## 后续可扩展功能

1. **GUI 界面** - 使用 Tauri 或 Electron
2. **智能路由** - 根据网络状况自动选择镜像
3. **缓存功能** - 本地缓存已下载的包
4. **Docker 镜像** - 提供 Docker 镜像方便部署
5. **VSCode 扩展** - 在 VSCode 中管理
6. **性能优化** - HTTP/2 支持、连接池

## 许可证

MIT
