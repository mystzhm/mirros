# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Mirros is a cross-platform tool that accelerates access to development package sources in China by automatically redirecting requests to domestic mirrors through a local proxy.

## Common Commands

```bash
# Install dependencies
npm install

# Build TypeScript
npm run build

# Development mode with auto-reload
npm run dev

# Run CLI
node dist/cli/index.js --help

# Run tests
npm test
```

## Architecture

```
mirros/
├── src/
│   ├── api/           # HTTP API server (port 38080)
│   ├── cert/          # CA certificate generation and installation
│   ├── cli/           # CLI commands
│   ├── config/        # Configuration loading and hot-reload
│   ├── dns/           # DNS optimization with DoH support
│   ├── logger/        # Structured logging system
│   ├── platform/      # Cross-platform system proxy settings
│   ├── proxy/         # HTTP/HTTPS proxy server with MITM
│   ├── rewrite/       # URL rewrite engine with rule matching
│   ├── service/       # System service management (launchd/systemd/Windows)
│   ├── speedtest/     # Mirror speed testing
│   └── types/         # TypeScript type definitions
├── config/
│   └── mirrors.yaml   # Default mirror rules configuration
└── dist/              # Compiled JavaScript output
```

## Key Components

### 1. Proxy Server (`src/proxy/server.ts`)
- HTTP proxy server on port 3128
- Handles CONNECT method for HTTPS tunneling
- MITM support for HTTPS traffic interception
- Request/response statistics tracking

### 2. URL Rewrite Engine (`src/rewrite/engine.ts`)
- Rule matching by domain, path prefix, or regex
- Action types: `domain_replace`, `prefix_proxy`, `regex_rewrite`
- Whitelist support for domains that should bypass proxy

### 3. Certificate Management (`src/cert/`)
- `generator.ts`: CA and domain certificate generation using node-forge
- `installer.ts`: Cross-platform certificate installation (macOS/Windows/Linux)

### 4. System Proxy (`src/platform/proxy.ts`)
- macOS: Uses `networksetup` command
- Windows: Modifies registry
- Linux: Sets environment variables and GNOME settings

### 5. API Server (`src/api/server.ts`)
- HTTP API on port 38080
- Endpoints: /api/status, /api/stats, /api/rules, /api/speedtest, /api/health

### 6. Speed Test (`src/speedtest/tester.ts`)
- Tests mirror latency in parallel
- Supports all configured mirror sources

### 7. Service Manager (`src/service/manager.ts`)
- macOS: launchd (LaunchDaemons)
- Linux: systemd
- Windows: sc command

## CLI Commands

```bash
mirros start              # Start proxy server
mirros stop               # Stop server and restore system proxy
mirros status             # Show current status
mirros trust-cert         # Install CA certificate
mirros untrust-cert       # Remove CA certificate
mirros rules              # List mirror rules
mirros stats              # Show request statistics
mirros dns --test         # Test DNS server speeds
mirros speedtest          # Test mirror speeds
mirros service install    # Install as system service
```

## Configuration

User configuration is stored in `~/.mirros/`:
- `config.yaml` - User preferences
- `mirrors.yaml` - Custom mirror rules (overrides defaults)
- `certs/` - CA certificate storage
- `logs/` - Log files
- `stats.json` - Request statistics

## Adding New Mirror Rules

Edit `config/mirrors.yaml` or create `~/.mirros/mirrors.yaml`:

```yaml
rules:
  - name: "My Custom Rule"
    match:
      domain: "example.com"
      path_prefix: "/api"
    action:
      type: "domain_replace"
      target: "mirror.example.com"
```

## Rule Types

| Type | Description | Example |
|------|-------------|---------|
| `domain_replace` | Replace domain only | pypi.org → pypi.tuna.tsinghua.edu.cn |
| `prefix_proxy` | Add prefix URL | github.com → ghproxy.com/https://github.com |
| `regex_rewrite` | Regex replacement | Complex URL transformations |

## Supported Mirror Sources

| Source | Mirrors |
|--------|---------|
| PyPI | Tsinghua, Aliyun, USTC |
| NPM | npmmirror, Huawei |
| Docker | DaoCloud, Aliyun, Tencent |
| Maven | Aliyun, Huawei |
| GitHub | ghproxy, gitclone |
| HuggingFace | hf-mirror |

## Debugging

Enable verbose logging:
```bash
mirros start --verbose
```

Or set log level:
```bash
mirros start --log-level debug
```

Log files are stored in `~/.mirros/logs/`.
