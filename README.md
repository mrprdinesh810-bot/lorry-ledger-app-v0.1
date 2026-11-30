# MR Transport Ledger

An offline-first **Windows Desktop Application** for managing lorry transport operations, multi-leg trips, freight income, diesel & trip expenses, vehicle/driver document expiries, and Excel financial reports.

[![CI Build](https://github.com/mrprdinesh810-bot/lorry-ledger-app-v0.1/actions/workflows/ci.yml/badge.svg)](https://github.com/mrprdinesh810-bot/lorry-ledger-app-v0.1/actions/workflows/ci.yml)
[![Platform](https://img.shields.io/badge/Platform-Windows%2010%2F11%20(x64)-blue)](https://github.com/mrprdinesh810-bot/lorry-ledger-app-v0.1/releases)
[![Electron](https://img.shields.io/badge/Electron-36-47848F?logo=electron&logoColor=white)](https://www.electronjs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)

---

## Features

- **Dashboard:** Monthly income, expenses, net profit/loss, pending payments across all trips, upcoming document expiries, and recent trips.
- **Lorries & Documents:** Vehicle registry (`reg_number`, `nickname`), per-lorry document tracking, renewal cost tracking, and 30-day expiry alerts.
- **Drivers:** Driver pool management with license numbers and license expiry alerts.
- **Multi-Leg Trips & Payment Tracking:**
  - Auto-numbered trips with multiple route legs (`From → To`, material, date, freight income).
  - Dual-driver assignment per trip.
  - **Default Paid** on creation/import with a **one-click Paid / Unpaid toggle** — mark only unpaid trips as pending while keeping others paid.
- **Expenses & Diesel Ledger:**
  - Quick inline add, bulk multi-row entry, and dedicated **Diesel entry** (`litres`, `rate`, `amount`).
  - Custom expense categories (pre-seeded with common transport categories).
- **Excel / CSV Ledger Importer (`Trips → Import Ledger`):**
  - Upload `.xlsx`, `.xls`, or `.csv` Lorry Ledger files (or paste CSV text) with a preview step.
  - Prompts to create a new lorry or assign to an existing lorry, auto-creates missing categories, and imports all trips, freight legs, diesel entries, and expenses.
- **Styled Excel Reports:** Lorry-wise date-range financial reports exported to `.xlsx` formatted in INR (`₹`).
- **Offline-First Storage & User-Chosen Backups:**
  - All data is saved locally on your PC (`mr-transport-ledger.json` in Windows `AppData`).
  - Choose a custom **Auto-Backup Folder** on your PC, export/restore `.json` backups manually, or connect **Google Drive Sync** ("Continue with Google") per user.
- **Security & App Lock:**
  - Protect the app with a local **Password** (SHA-256 hashed) and optional **Windows Hello Fingerprint** unlock.
- **Online Auto-Update Popup:**
  - Automatically checks GitHub Releases when connected to the internet and shows an in-app update dialog when a new version is published.

---

## Installation (Windows)

1. Download the latest `MR Transport Ledger Setup x.x.x.exe` from the [Releases](https://github.com/mrprdinesh810-bot/lorry-ledger-app-v0.1/releases) page.
2. Run the installer to install **MR Transport Ledger** with Start Menu and Desktop shortcuts.

---

## Development & Building from Source

### Prerequisites
- [Node.js](https://nodejs.org/) v20+ and `npm`

### Commands

```bash
# Install dependencies
npm install

# Run web dev server (browser)
npm run dev

# Build production bundle and launch Electron desktop app
npm run electron

# Package portable Windows folder (electron-release/)
npm run electron:pack:win

# Build Windows NSIS Setup installer (electron-installer/)
npm run electron:installer
```

### Optional: Bundling Google Drive OAuth Client ID
To enable one-click **Continue with Google (Connect Drive)** without users entering a Client ID:
1. Enable **Google Drive API** in [Google Cloud Console](https://console.cloud.google.com/) and create an **OAuth client ID (Desktop app)**.
2. Add your `clientId` and `clientSecret` to `electron/google-config.json` before running `npm run electron:installer`.

---

## Project Structure

```text
├── electron/
│   ├── main.cjs              # Electron main process, local DB, backup, Windows Hello & OAuth IPC
│   ├── preload.cjs           # Context-isolated preload bridge
│   └── google-config.json    # Optional bundled Google Desktop OAuth config
├── src/
│   ├── components/           # Sidebar, LockScreen, ImportLedgerDialog, UpdateChecker, UI primitives
│   ├── integrations/         # Offline local storage engine (Supabase-compatible query API)
│   ├── lib/                  # Ledger CSV/Excel importer & local security helpers
│   └── routes/               # Dashboard, Lorries, Drivers, Trips, Expenses, Documents, Reports, Settings
├── package.json
└── vite.config.ts
```

---

## License

This project is licensed under the [MIT License](./LICENSE).
