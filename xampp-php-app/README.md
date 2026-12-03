# LedgerLens (XAMPP PHP 8+ / MySQL Edition)

## Quick Start with XAMPP

1. Start **Apache** and **MySQL** in the XAMPP Control Panel.
2. Copy this folder into `C:\xampp\htdocs\ledgerlens` (or `/Applications/XAMPP/htdocs/ledgerlens`).
3. Open `http://localhost/phpmyadmin` and import `database/schema.sql`.
4. *(Optional)* Import `database/seed.sql` for sample test receipts (`demo@ledgerlens.local` / `DemoPassword123!`).
5. Copy `.env.example` to `.env` and fill in your `DB_*` settings and server-side `GEMINI_API_KEY`.
6. Open `http://localhost/ledgerlens/public/` in your browser.
