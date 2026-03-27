# Mirros

一个跨平台的开发源镜像加速工具，通过本地代理自动将官方源请求重定向到国内镜像。

## 功能特性

- 🔧 **零配置使用**：无需修改 pip/npm/docker 等配置文件
- 🚀 **自动加速**：自动将请求重定向到国内镜像源
- 🔒 **HTTPS 支持**：通过 MITM 代理支持 HTTPS 流量
- 💻 **跨平台**：支持 macOS、Windows、Linux
- 📊 **请求统计**：实时统计请求数、流量、重写率
- ⚡ **镜像测速**：自动测试镜像源速度，选择最快的镜像
- 🌐 **DNS 优选**：支持 DoH，解决 DNS 污染问题
- 🔧 **系统服务**：支持安装为系统服务，开机自启
- 🖥️ **HTTP API**：提供 API 接口，便于集成

## 支持的镜像源

### Python
| 源 | 镜像 |
|---|---|
| PyPI | 清华源、阿里云、中科大、豆瓣、腾讯云 |
| Anaconda | 清华源、中科大、北外 |

### Node.js
| 源 | 镜像 |
|---|---|
| NPM Registry | npmmirror、华为云、腾讯云 |
| Node.js Dist | npmmirror、清华源、中科大 |
| Yarn | npmmirror |

### Java
| 源 | 镜像 |
|---|---|
| Maven Central | 阿里云、华为云、腾讯云 |
| Gradle | 腾讯云、阿里云 |

### Go
| 源 | 镜像 |
|---|---|
| Go Modules | 七牛云、阿里云、goproxy.io、字节跳动 |

### Rust
| 源 | 镜像 |
|---|---|
| crates.io | 清华源、中科大、字节跳动 |
| Rustup | rsproxy.cn、清华源、中科大 |

### Ruby
| 源 | 镜像 |
|---|---|
| RubyGems | Ruby China、清华源 |

### PHP
| 源 | 镜像 |
|---|---|
| Packagist | 阿里云、腾讯云、华为云 |

### Docker & 容器
| 源 | 镜像 |
|---|---|
| Docker Hub | DaoCloud、阿里云、腾讯云、中科大、网易 |
| GCR | DaoCloud、阿里云 |
| GHCR | DaoCloud |
| Quay.io | DaoCloud |
| K8s GCR | DaoCloud |

### GitHub
| 资源 | 镜像 |
|---|---|
| Releases | ghproxy、gitclone、fastgit、kgithub |
| Raw Files | ghproxy |
| Archive | ghproxy |
| Codeload | ghproxy |

### AI/ML
| 源 | 镜像 |
|---|---|
| HuggingFace | hf-mirror、阿里云 |

### Linux
| 源 | 镜像 |
|---|---|
| Alpine | 清华源、中科大、阿里云 |
| Ubuntu | 清华源、中科大、阿里云、华为云 |
| Debian | 清华源、中科大、阿里云 |

### Flutter/Dart
| 源 | 镜像 |
|---|---|
| Flutter SDK | Flutter CN、清华源 |
| Pub.dev | Flutter CN、腾讯云 |

### Android
| 源 | 镜像 |
|---|---|
| Android SDK | 清华源、腾讯云 |
| Google Maven | 阿里云 |

### Database
| 源 | 镜像 |
|---|---|
| Redis | 清华源、华为云 |
| MySQL | 清华源 |
| PostgreSQL | 清华源 |
| MongoDB | 清华源 |

### Kubernetes
| 源 | 镜像 |
|---|---|
| K8s Binaries | 中科大、阿里云 |
| Minikube | 中科大 |
| Helm Charts | 中科大 |

### IDE
| 源 | 镜像 |
|---|---|
| VSCode | 中科大 |
| JetBrains | 清华源 |

## 安装

```bash
# 克隆仓库
git clone https://github.com/your-repo/mirros.git
cd mirros

# 安装依赖
npm install

# 构建
npm run build
```

## 使用方法

### 基本命令

```bash
# 安装 CA 证书 (首次使用需要)
mirros trust-cert

# 启动代理服务
mirros start

# 查看状态
mirros status

# 查看规则 (68 条规则)
mirros rules

# 查看统计
mirros stats

# 停止服务
mirros stop
```

### 镜像测速

```bash
# 列出所有支持的源
mirros speedtest --list

# 测试指定源
mirros speedtest --source pypi.org
mirros speedtest --source docker
mirros speedtest --source golang

# 测试指定分类
mirros speedtest --category Python
mirros speedtest --category Docker
mirros speedtest --category "Node.js"

# 测试所有源
mirros speedtest --all

# 只显示最快的镜像
mirros speedtest --all --fastest
```

### DNS 工具

```bash
# 测试 DNS 服务器速度
mirros dns --test

# 清除 DNS 缓存
mirros dns --clear-cache
```

### 系统服务

```bash
# 安装为系统服务
mirros service install

# 启动服务
mirros service start

# 查看服务状态
mirros service status

# 停止服务
mirros service stop

# 卸载服务
mirros service uninstall
```

### HTTP API

API 服务默认在 `http://127.0.0.1:38080` 运行：

```bash
# 健康检查
curl http://127.0.0.1:38080/api/health

# 获取状态
curl http://127.0.0.1:38080/api/status

# 获取统计
curl http://127.0.0.1:38080/api/stats

# 获取规则
curl http://127.0.0.1:38080/api/rules

# 测速
curl http://127.0.0.1:38080/api/speedtest?source=pypi.org

# 重新加载规则
curl -X POST http://127.0.0.1:38080/api/rules/reload
```

## 工作原理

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

## 配置

配置文件位于 `~/.mirros/` 目录：

- `config.yaml` - 用户配置
- `mirrors.yaml` - 镜像规则 (可自定义)
- `certs/` - CA 证书存储
- `logs/` - 日志文件
- `stats.json` - 请求统计

## 添加自定义镜像规则

创建 `~/.mirros/mirrors.yaml`：

```yaml
version: "2.0"
rules:
  - name: "My Custom Rule"
    match:
      domain: "example.com"
      path_prefix: "/api"
    action:
      type: "domain_replace"
      target: "mirror.example.com"

whitelist:
  - "localhost"
  - "*.local"
```

## 支持的规则类型

| 类型 | 描述 | 示例 |
|------|------|------|
| `domain_replace` | 仅替换域名 | pypi.org → pypi.tuna.tsinghua.edu.cn |
| `prefix_proxy` | 添加前缀 URL | github.com → ghproxy.com/https://github.com |
| `regex_rewrite` | 正则替换 | 复杂 URL 转换 |

## 注意事项

1. 首次使用需要安装 CA 证书以支持 HTTPS 代理
2. macOS 可能需要输入密码来安装证书
3. Windows 可能需要以管理员身份运行
4. Linux 可能需要使用 sudo 安装证书

## 项目结构

```
mirros/
├── src/
│   ├── api/           # HTTP API 服务
│   ├── cert/          # CA 证书管理
│   ├── cli/           # CLI 命令
│   ├── config/        # 配置加载和热更新
│   ├── dns/           # DNS 优选
│   ├── logger/        # 日志系统
│   ├── platform/      # 跨平台系统代理
│   ├── proxy/         # HTTP/HTTPS 代理
│   ├── rewrite/       # URL 重写引擎
│   ├── service/       # 系统服务管理
│   ├── speedtest/     # 镜像测速
│   └── types/         # 类型定义
└── config/
    └── mirrors.yaml   # 默认镜像规则 (68条)
```

## 统计

| 指标 | 数值 |
|------|------|
| 源代码文件 | 34 个 |
| CLI 命令 | 10+ 个 |
| 镜像规则 | **68 条** |
| 支持的源 | **16 类** |
| 镜像服务器 | **50+** |

## License

MIT
