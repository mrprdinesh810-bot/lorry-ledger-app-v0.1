# Security Policy

## Supported Versions

| Version | Supported          |
|---------|--------------------|
| 1.0.x   | ✅ Yes             |
| < 1.0   | ❌ No              |

## How Data is Stored

MR Transport Ledger is an **offline-first** application. All your data is stored locally on your Windows PC:

- **Database:** `%APPDATA%/mr-transport-ledger/mr-transport-ledger.json`
- **Passwords:** SHA-256 hashed, stored in `localStorage` — never sent over the network
- **Biometrics:** Windows Hello verification runs entirely on-device via the Windows Security API
- **Google Drive:** OAuth tokens are stored locally; backup files are written to your personal Drive only

**No data is ever sent to our servers.** The only network calls are:
1. GitHub API (to check for app updates)
2. Google APIs (only if you enable Google Drive sync)

## Reporting a Vulnerability

If you discover a security vulnerability, please **do not** open a public issue.

Instead, email **mrprdinesh810@gmail.com** with:

- A description of the vulnerability
- Steps to reproduce
- Potential impact

We will respond within **48 hours** and work with you to resolve the issue before any public disclosure.

## Security Best Practices

- Always download the app from the [official Releases page](https://github.com/mrprdinesh810-bot/lorry-ledger-app-v0.1/releases)
- Enable the app lock (Settings → Security) to protect your data
- Use Windows Hello biometric lock for the strongest protection
- Keep your app updated — it checks for updates automatically on launch
