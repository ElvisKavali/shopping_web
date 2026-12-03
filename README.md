# LedgerLens — AI-Powered Smart Shopping Receipt & Price Tracker

## Two Included Distributions

1. **Live Cloud / Node.js Preview (Root Directory)**:
   - Runs directly in AI Studio on port `3000` (`npm run dev` / `npm start`) using Express, `node:sqlite`, `@google/genai`, Chart.js, jsPDF, and SheetJS (`xlsx`).
2. **XAMPP / PHP 8+ / MySQL Package (`/xampp-php-app/`)**:
   - Complete PHP 8+ / PDO MySQL / Bootstrap 5 / Chart.js / Vanilla JS implementation ready for local XAMPP deployment (also downloadable as a `.zip` from **Settings & Profile** inside the live app).

---

## XAMPP Installation Instructions (PHP 8+ & MySQL)

1. **Install XAMPP**: Download and install XAMPP (PHP 8.1+ and MariaDB/MySQL) and start **Apache** and **MySQL** from the XAMPP Control Panel.
2. **Copy Project Folder**:
   - Copy the `xampp-php-app` folder into `C:\xampp\htdocs\ledgerlens` (Windows) or `/Applications/XAMPP/htdocs/ledgerlens` (macOS).
3. **Create & Import the Database via phpMyAdmin**:
   - Open `http://localhost/phpmyadmin`.
   - Click **Import** and select `database/schema.sql` to create `ledgerlens_db` and all 9 normalized tables (`users`, `user_settings`, `stores`, `product_categories`, `products`, `receipts`, `receipt_items`, `price_history`, `notifications`).
   - *(Optional)* Import `database/seed.sql` to load sample Naivas & Carrefour test receipts (`demo@ledgerlens.local` / `DemoPassword123!`).
4. **Configure Environment Variables**:
   - Copy `.env.example` to `.env` inside `htdocs/ledgerlens/`.
   - Set your database credentials (`DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASS`).
   - Add your server-side Gemini API key (`GEMINI_API_KEY=...`). Never expose this key in frontend JavaScript.
5. **Run the Application**:
   - Visit `http://localhost/ledgerlens/public/` in your browser.

---

## Live AI Studio Preview Setup (Node.js)

1. Ensure `GEMINI_API_KEY` is configured in AI Studio **Settings > Secrets** (or `.env`).
2. Run `npm install` and `npm run dev` (starts Express + Vite on `http://localhost:3000`).
3. Create an account, then either scan a real/sample receipt on **Scan Receipt** or click **Load Sample Test Receipts** on the Dashboard to inspect all 7 Chart.js visualizations, Price History, Supermarket Comparison, Smart Alerts, Reports (CSV/Excel/PDF), and the AI Shopping Analyst.
