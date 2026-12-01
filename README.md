<div align="center">

# 🚛 MR Transport Ledger

### The Complete Lorry Transport Business Manager

**An offline-first Windows desktop & Android mobile app to manage trips, freight income, expenses, drivers, vehicles, documents & financial reports — all in one place.**

[![CI Build](https://github.com/mrprdinesh810-bot/lorry-ledger-app-v0.1/actions/workflows/ci.yml/badge.svg)](https://github.com/mrprdinesh810-bot/lorry-ledger-app-v0.1/actions/workflows/ci.yml)
[![Release](https://github.com/mrprdinesh810-bot/lorry-ledger-app-v0.1/actions/workflows/release.yml/badge.svg)](https://github.com/mrprdinesh810-bot/lorry-ledger-app-v0.1/actions/workflows/release.yml)
[![Latest Release](https://img.shields.io/github/v/release/mrprdinesh810-bot/lorry-ledger-app-v0.1?color=28a745&label=Latest%20Release&logo=github)](https://github.com/mrprdinesh810-bot/lorry-ledger-app-v0.1/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/mrprdinesh810-bot/lorry-ledger-app-v0.1/total?color=blue&label=Downloads&logo=windows)](https://github.com/mrprdinesh810-bot/lorry-ledger-app-v0.1/releases)

[![Electron](https://img.shields.io/badge/Electron-36-47848F?style=flat&logo=electron&logoColor=white)](https://www.electronjs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=flat&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=flat&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)
[![Platform](https://img.shields.io/badge/Platform-Windows%2010%2F11%20(x64)-0078D4?style=flat&logo=windows&logoColor=white)](https://github.com/mrprdinesh810-bot/lorry-ledger-app-v0.1/releases)

---

**[📥 Download Latest](#-quick-install)** · **[✨ Features](#-features)** · **[🏗️ Build from Source](#%EF%B8%8F-development--building-from-source)** · **[📄 Changelog](./CHANGELOG.md)** · **[🤝 Contributing](./CONTRIBUTING.md)**

</div>

---

## 🎯 Why MR Transport Ledger?

> Managing a lorry transport business involves juggling **trips, payments, diesel costs, vehicle documents, driver records, and financial reports** — often across scattered notebooks and spreadsheets.
>
> **MR Transport Ledger** brings everything into one **offline-first, secure, Windows desktop application** that works without internet and keeps your data on **your** machine.

---

## 📥 Quick Install

| Step | Action |
|:----:|--------|
| **1** | Go to the [**Releases**](https://github.com/mrprdinesh810-bot/lorry-ledger-app-v0.1/releases/latest) page |
| **2** | Download **`MR Transport Ledger Setup x.x.x.exe`** |
| **3** | Run the installer → Desktop & Start Menu shortcuts are created automatically |
| **4** | Launch the app — it auto-checks for updates on every startup 🚀 |

> [!TIP]
> The app works **completely offline**. Internet is only needed for Google Drive sync and automatic updates.

---

## ✨ Features

### 📊 Dashboard
> Real-time overview of your transport business at a glance.
- Monthly **income, expenses, net profit/loss**
- **Pending payment** tracker across all trips
- **Upcoming document expiries** (30-day alerts)
- Recent trip activity feed

### 🚛 Lorries & Documents
> Manage your entire fleet with document tracking.
- Vehicle registry with **registration number** & **nickname**
- Per-lorry document tracking (Insurance, Permit, FC, Tax, etc.)
- **Renewal cost tracking** with history
- ⚠️ 30-day **expiry alerts** on the dashboard

### 👨‍✈️ Drivers
> Keep your driver pool organized.
- Driver profiles with **license numbers**
- **License expiry tracking** and alerts
- Assign up to **2 drivers per trip**

### 🗺️ Multi-Leg Trips & Payments
> Handle complex multi-stop trips with ease.
- Auto-numbered trips with **multiple route legs** (`From → To`)
- Each leg tracks: material, date, and freight income
- **Default Paid** on creation — only mark unpaid when needed
- One-click **Paid ↔ Unpaid toggle**
- Partial payment history with separate **Trip Date** vs **Paid Date**
- **Bulk actions:** select multiple trips → Mark Paid / Unpaid / Delete

### 💰 Expenses & Diesel Ledger
> Track every rupee going out.
- Quick inline add & **bulk multi-row entry**
- Dedicated **Diesel entry** with `litres × rate = amount`
- Custom expense categories (pre-seeded with common transport categories)
- Link expenses to specific trips

### 📤 Excel / CSV Ledger Importer
> Migrate your existing data in minutes.
- Upload **`.xlsx`**, **`.xls`**, or **`.csv`** lorry ledger files
- Or simply **paste CSV text**
- **Preview step** — review, edit, mark paid/unpaid before importing
- Auto-creates missing lorries and categories
- Imports trips, freight legs, diesel entries, and expenses

### 📈 Styled Excel Reports
> Generate professional financial reports.
- **Lorry-wise, date-range** financial reports
- Exported to **`.xlsx`** with INR (`₹`) formatting
- Styled headers, borders, and summaries

### 🔒 Security & App Lock
> Keep your financial data private.
- **Password protection** (SHA-256 hashed, stored locally)
- **Windows Hello** support — unlock with **fingerprint, face, or PIN**
- Lock screen activates on app launch

### 💾 Backup & Sync
> Your data, your way. Multiple backup options.

| Method | Description |
|--------|-------------|
| **Local Auto-Backup** | Choose a folder → app writes backups automatically |
| **Manual Export/Import** | Export `.json` backup file anytime, restore from file |
| **Google Drive Sync** | One-click "Continue with Google" → sync to your Drive |

### 🔄 Automatic Updates
> Always stay on the latest version.
- Checks GitHub Releases **automatically on every app launch**
- Shows a **non-intrusive dialog** with version info and release notes
- **One-click download & install** with progress bar
- Falls back to opening the browser if auto-install fails
- Skips silently when offline

---

## 🏗️ Development & Building from Source

### Prerequisites

- [**Node.js**](https://nodejs.org/) v20+ with `npm`
- Windows 10/11 x64 (for Electron builds)

### Getting Started

```bash
# Clone the repository
git clone https://github.com/mrprdinesh810-bot/lorry-ledger-app-v0.1.git
cd lorry-ledger-app-v0.1

# Install dependencies
npm install

# Start development server (browser)
npm run dev
```

### Build Commands

| Command | Description |
|---------|-------------|
| `npm run dev` | Start Vite dev server (browser at `localhost:5173`) |
| `npm run build` | TypeScript check + production build |
| `npm run electron` | Build & launch as Electron desktop app |
| `npm run electron:dev` | Dev mode with hot-reload in Electron |
| `npm run electron:pack:win` | Package portable Windows folder |
| `npm run electron:installer` | Build Windows NSIS Setup installer |
| `npm test` | Run Vitest unit & business-rule tests |
| `npm run mobile:sync` | Build web assets & sync Capacitor Android |

### Optional: Google Drive OAuth Setup

To enable **one-click "Continue with Google"** without users entering credentials:

1. Enable **Google Drive API** in [Google Cloud Console](https://console.cloud.google.com/)
2. Create an **OAuth client ID** (Desktop app type)
3. Copy `electron/google-config.example.json` to `electron/google-config.json` (gitignored) and add your credentials:
   ```json
   {
     "clientId": "your-client-id.apps.googleusercontent.com",
     "clientSecret": "your-client-secret"
   }
   ```
4. Build the installer — credentials are bundled securely

---

## 📁 Project Structure

```
MR Transport Ledger
├── 📂 .github/
│   └── 📂 workflows/
│       ├── ci.yml                  # CI — typecheck & build on every push/PR
│       └── release.yml             # CD — build installer & publish GitHub Release on tags
│
├── 📂 electron/
│   ├── main.cjs                    # Main process — DB, backup, auth, OAuth, auto-updater
│   ├── preload.cjs                 # Context-isolated IPC bridge
│   ├── icon.ico                    # App icon
│   └── google-config.example.json  # Template for optional Google OAuth config
│
├── 📂 src/
│   ├── 📂 components/
│   │   ├── app-sidebar.tsx         # Navigation sidebar
│   │   ├── import-ledger-dialog.tsx # Excel/CSV import with preview
│   │   ├── lock-screen.tsx         # Password & Windows Hello lock
│   │   ├── update-checker.tsx      # Auto-update dialog & progress
│   │   └── 📂 ui/                  # Reusable UI primitives (Radix + Tailwind)
│   │
│   ├── 📂 integrations/
│   │   └── 📂 supabase/
│   │       └── client.ts           # Offline local storage engine
│   │
│   ├── 📂 lib/
│   │   ├── ledger-importer.ts      # Excel/CSV parser & data mapper
│   │   ├── security.ts             # Password hashing & security settings
│   │   └── utils.ts                # Shared utilities
│   │
│   └── 📂 routes/
│       └── 📂 _authenticated/
│           ├── dashboard.tsx       # 📊 Business overview
│           ├── lorries.tsx         # 🚛 Fleet management
│           ├── drivers.tsx         # 👨‍✈️ Driver pool
│           ├── trips.tsx           # 🗺️ Trips & payments
│           ├── expenses.tsx        # 💰 Expenses & diesel
│           ├── documents.tsx       # 📄 Document tracker
│           ├── reports.tsx         # 📈 Excel report generator
│           └── settings.tsx        # ⚙️ Backup, security & updates
│
├── CHANGELOG.md
├── CONTRIBUTING.md
├── LICENSE
├── package.json
└── vite.config.ts
```

---

## 🛠️ Tech Stack

<table>
<tr>
<td align="center" width="120">
<strong>Electron 36</strong><br/>
<sub>Desktop Shell</sub>
</td>
<td align="center" width="120">
<strong>React 19</strong><br/>
<sub>UI Framework</sub>
</td>
<td align="center" width="120">
<strong>TypeScript 5.8</strong><br/>
<sub>Type Safety</sub>
</td>
<td align="center" width="120">
<strong>Vite 6</strong><br/>
<sub>Build Tool</sub>
</td>
<td align="center" width="120">
<strong>Tailwind CSS 4</strong><br/>
<sub>Styling</sub>
</td>
</tr>
<tr>
<td align="center" width="120">
<strong>Radix UI</strong><br/>
<sub>Accessible Components</sub>
</td>
<td align="center" width="120">
<strong>TanStack Router</strong><br/>
<sub>File-based Routing</sub>
</td>
<td align="center" width="120">
<strong>SheetJS</strong><br/>
<sub>Excel Read/Write</sub>
</td>
<td align="center" width="120">
<strong>electron-updater</strong><br/>
<sub>Auto Updates</sub>
</td>
<td align="center" width="120">
<strong>Windows Hello</strong><br/>
<sub>Biometric Auth</sub>
</td>
</tr>
</table>

---

## 🔄 CI/CD Pipeline

```
Push to main ──► CI Build (typecheck + build) ──► ✅ Green badge
                                                        
Push tag v* ──► Release Workflow ──► Build NSIS Installer
                                 ──► Generate latest.yml
                                 ──► Publish GitHub Release
                                 ──► Users get auto-update notification 🔔
```

---

## 🗺️ Roadmap

- [x] Multi-leg trip management with payment tracking
- [x] Excel/CSV ledger import with preview
- [x] Styled Excel financial reports
- [x] Password + Windows Hello biometric lock
- [x] Google Drive cloud backup & sync
- [x] Automatic in-app updates via GitHub Releases
- [x] Android mobile app (Capacitor + SQLCipher encrypted storage, biometrics, `.xlsx` sharing, expiry notifications, APK updater)
- [ ] Multi-language support (Tamil, Hindi, English)
- [ ] SMS/WhatsApp payment reminders
- [ ] GST invoice generation
- [ ] Multi-user support with role-based access

---

## 🤝 Contributing

We welcome contributions! See [**CONTRIBUTING.md**](./CONTRIBUTING.md) for setup instructions.

```bash
# Quick start
git clone https://github.com/mrprdinesh810-bot/lorry-ledger-app-v0.1.git
cd lorry-ledger-app-v0.1
npm install
npm run dev
```

---

## 📄 License

This project is licensed under the [**MIT License**](./LICENSE) — free for personal and commercial use.

---

<div align="center">

**Made with ❤️ for the Indian transport industry**

🚛 *Manage your fleet. Track your money. Grow your business.* 🚛

[![GitHub Stars](https://img.shields.io/github/stars/mrprdinesh810-bot/lorry-ledger-app-v0.1?style=social)](https://github.com/mrprdinesh810-bot/lorry-ledger-app-v0.1)
[![GitHub Forks](https://img.shields.io/github/forks/mrprdinesh810-bot/lorry-ledger-app-v0.1?style=social)](https://github.com/mrprdinesh810-bot/lorry-ledger-app-v0.1/fork)

</div>
