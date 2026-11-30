# Changelog

All notable changes to **MR Transport Ledger** are documented in this file.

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
