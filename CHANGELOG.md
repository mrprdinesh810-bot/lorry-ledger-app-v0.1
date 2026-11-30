# Changelog

All notable changes to **MR Transport Ledger** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.1] - 2026-12-01

### Fixed
- **Ledger Import:** Trip header date parsing now correctly captures the full date string (e.g., `10-02-25`) instead of stopping at the first digit. Previously, importing a ledger would show the current date instead of the actual trip date.
- **Ledger Import:** Payment date (`paidDate`) now correctly uses the parsed trip date from the ledger file instead of defaulting to today's date.

### Added
- **Automatic Updates:** App now checks for updates automatically on every launch (when online) and shows a dialog with version info, release notes, download progress bar, and one-click install.
- **GitHub Actions Release Workflow:** New CI/CD pipeline that builds the NSIS installer and publishes releases with `latest.yml` for the auto-updater.

## [1.0.0] - 2026-11-30

### Added
- Offline-first Windows desktop application built with Electron, React, TypeScript, and Vite.
- Local atomic JSON database in Windows `AppData` (`mr-transport-ledger.json`).
- **Dashboard:** Monthly income, expenses, net profit/loss, pending payments, expiring documents, and recent trips.
- **Lorries & Drivers:** Vehicle registry, document expiry alerts, renewal cost tracking, and driver license tracking.
- **Multi-Leg Trips & Payments:** Dual-driver assignment, multi-stop legs, default-Paid status with one-click Paid/Unpaid toggle, and partial payment history.
- **Expenses & Diesel Ledger:** Quick inline add, bulk multi-row add, diesel entry (`litres` & `rate`), and custom categories.
- **Excel / CSV Ledger Importer:** Upload `.xlsx`, `.xls`, or `.csv` lorry ledgers with preview, new-lorry prompt, and automatic category/diesel parsing.
- **Styled Excel Reports:** Date-range lorry ledger export in INR (`₹`).
- **Security & Backups:** Password app lock + optional Windows Hello fingerprint unlock, user-chosen auto-backup folder, `.json` export/restore, and per-user Google Drive sync.
- **Online Auto-Update Popup:** Automatic GitHub Releases update check when online.

[1.0.1]: https://github.com/mrprdinesh810-bot/lorry-ledger-app-v0.1/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/mrprdinesh810-bot/lorry-ledger-app-v0.1/releases/tag/v1.0.0
