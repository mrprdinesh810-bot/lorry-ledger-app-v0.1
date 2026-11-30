# 🤝 Contributing to MR Transport Ledger

Thank you for your interest in contributing to MR Transport Ledger! Every contribution — whether it's a bug fix, feature, documentation improvement, or translation — is welcome.

## 📋 Table of Contents

- [Getting Started](#-getting-started)
- [Development Workflow](#-development-workflow)
- [Project Architecture](#-project-architecture)
- [Pull Request Guidelines](#-pull-request-guidelines)
- [Code Style](#-code-style)
- [Reporting Bugs](#-reporting-bugs)
- [Feature Requests](#-feature-requests)

---

## 🚀 Getting Started

### Prerequisites

- **Node.js** v20 or later ([download](https://nodejs.org/))
- **Git** ([download](https://git-scm.com/))
- **Windows 10/11 x64** (required for Electron features like Windows Hello)

### Setup

```bash
# 1. Fork the repository on GitHub, then clone your fork
git clone https://github.com/<your-username>/lorry-ledger-app-v0.1.git
cd lorry-ledger-app-v0.1

# 2. Install dependencies
npm install

# 3. Start development server (opens in browser at localhost:5173)
npm run dev
```

---

## 🔧 Development Workflow

### Browser Development (fastest iteration)
```bash
npm run dev
```
The app runs in the browser with hot-reload. Most UI changes can be developed this way.

### Desktop Development (Electron)
```bash
# Build + launch desktop app
npm run electron

# Or use hot-reload mode (dev server + Electron together)
npm run electron:dev
```

### Building Installer
```bash
# Build the Windows NSIS installer (output: electron-installer/)
npm run electron:installer
```

### Type Checking
```bash
# TypeScript compilation check
npm run build
```

---

## 🏗️ Project Architecture

| Directory | Purpose |
|-----------|---------|
| `electron/` | Main process (Node.js) — DB, IPC handlers, Windows Hello, OAuth, auto-updater |
| `src/components/` | React components — sidebar, lock screen, import dialog, update checker |
| `src/components/ui/` | Reusable UI primitives built on Radix UI + Tailwind CSS |
| `src/integrations/` | Offline local storage engine with Supabase-compatible query API |
| `src/lib/` | Business logic — Excel/CSV importer, security helpers |
| `src/routes/` | File-based routing (TanStack Router) — one file per page |

### Key Conventions
- **Offline-first**: All data lives in a local JSON file. No server required.
- **Context isolation**: The Electron main process communicates with the renderer exclusively via `ipcMain.handle` / `ipcRenderer.invoke` through `preload.cjs`.
- **Component library**: UI primitives are in `src/components/ui/` — use them instead of raw HTML elements.

---

## 📝 Pull Request Guidelines

1. **Fork** the repository and create a **feature branch** from `main`:
   ```bash
   git checkout -b feature/my-awesome-feature
   ```

2. **Make your changes** with clear, focused commits.

3. **Ensure the build passes** with zero TypeScript or Vite errors:
   ```bash
   npm run build
   ```

4. **Test in Electron** if your change affects desktop features:
   ```bash
   npm run electron
   ```

5. **Open a Pull Request** describing:
   - What you changed and why
   - Screenshots (if UI changes)
   - Any breaking changes

---

## 🎨 Code Style

- **TypeScript** for all source files (strict mode)
- **React functional components** with hooks
- **Tailwind CSS** for styling (no inline styles or CSS modules)
- **Meaningful variable names** — avoid abbreviations
- Use existing UI components from `src/components/ui/`

---

## 🐛 Reporting Bugs

Found a bug? Please [open an issue](https://github.com/mrprdinesh810-bot/lorry-ledger-app-v0.1/issues/new) with:

- **Steps to reproduce** the bug
- **Expected behavior** vs **actual behavior**
- **App version** (shown in Settings)
- **Windows version** (e.g., Windows 11 23H2)
- Screenshots or screen recordings if applicable

---

## 💡 Feature Requests

Have an idea? [Open an issue](https://github.com/mrprdinesh810-bot/lorry-ledger-app-v0.1/issues/new) with the **Feature Request** label and describe:

- **The problem** you want to solve
- **Your proposed solution**
- **Alternatives** you've considered

---

<div align="center">

**Thank you for helping make MR Transport Ledger better! 🚛**

</div>
