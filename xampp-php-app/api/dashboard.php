<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/config/database.php';
require_once dirname(__DIR__) . '/includes/security.php';

$userId = requireAuthUserId();
$pdo = getDb();

$today = date('Y-m-d');
$weekAgo = date('Y-m-d', strtotime('-6 days'));
$monthPrefix = date('Y-m');

$spendToday = (float) $pdo->query("SELECT COALESCE(SUM(total_amount),0) FROM receipts WHERE user_id = {$userId} AND purchase_date = '{$today}'")->fetchColumn();
$spendWeekStmt = $pdo->prepare('SELECT COALESCE(SUM(total_amount),0) FROM receipts WHERE user_id = ? AND purchase_date >= ?');
$spendWeekStmt->execute([$userId, $weekAgo]);
$spendWeek = (float) $spendWeekStmt->fetchColumn();

$spendMonthStmt = $pdo->prepare("SELECT COALESCE(SUM(total_amount),0) FROM receipts WHERE user_id = ? AND DATE_FORMAT(purchase_date, '%Y-%m') = ?");
$spendMonthStmt->execute([$userId, $monthPrefix]);
$spendMonth = (float) $spendMonthStmt->fetchColumn();

$countStmt = $pdo->prepare('SELECT COUNT(*) FROM receipts WHERE user_id = ?');
$countStmt->execute([$userId]);
$receiptsCount = (int) $countStmt->fetchColumn();

$dailyStmt = $pdo->prepare('SELECT purchase_date AS label, SUM(total_amount) AS total FROM receipts WHERE user_id = ? GROUP BY purchase_date ORDER BY purchase_date ASC LIMIT 30');
$dailyStmt->execute([$userId]);

$catStmt = $pdo->prepare(
    "SELECT COALESCE(c.name, 'Other') AS category, SUM(ri.total_price) AS total
     FROM receipt_items ri
     LEFT JOIN products p ON p.id = ri.product_id
     LEFT JOIN product_categories c ON c.id = p.category_id
     WHERE ri.user_id = ?
     GROUP BY category ORDER BY total DESC"
);
$catStmt->execute([$userId]);

$storeStmt = $pdo->prepare('SELECT store_name AS store, SUM(total_amount) AS total FROM receipts WHERE user_id = ? GROUP BY store_name ORDER BY total DESC');
$storeStmt->execute([$userId]);

$notifStmt = $pdo->prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 20');
$notifStmt->execute([$userId]);

jsonResponse([
    'kpis' => [
        'spend_today'    => $spendToday,
        'spend_week'     => $spendWeek,
        'spend_month'    => $spendMonth,
        'receipts_count' => $receiptsCount,
    ],
    'charts' => [
        'daily_spend'       => $dailyStmt->fetchAll(),
        'spend_by_category' => $catStmt->fetchAll(),
        'spend_by_store'    => $storeStmt->fetchAll(),
    ],
    'notifications' => $notifStmt->fetchAll(),
]);
