<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/config/database.php';
require_once dirname(__DIR__) . '/includes/security.php';
require_once dirname(__DIR__) . '/includes/gemini_client.php';

$userId = requireAuthUserId();
verifyCsrfHeader();
$body = getJsonBody();
$question = trim((string) ($body['question'] ?? ''));

if ($question === '') {
    jsonError('Question is required.');
}

$pdo = getDb();
$receiptsStmt = $pdo->prepare('SELECT store_name, purchase_date, currency, total_amount FROM receipts WHERE user_id = ? ORDER BY purchase_date DESC LIMIT 50');
$receiptsStmt->execute([$userId]);

$itemsStmt = $pdo->prepare(
    'SELECT p.name AS product_name, s.name AS store_name, ph.unit_price, ph.quantity, ph.total_price, ph.currency, ph.recorded_date
     FROM price_history ph
     JOIN products p ON p.id = ph.product_id
     LEFT JOIN stores s ON s.id = ph.store_id
     WHERE ph.user_id = ?
     ORDER BY ph.recorded_date DESC LIMIT 150'
);
$itemsStmt->execute([$userId]);

try {
    $answer = askShoppingAnalystPhp($question, [
        'receipts'      => $receiptsStmt->fetchAll(),
        'price_history' => $itemsStmt->fetchAll(),
    ]);
    jsonResponse(['answer' => $answer]);
} catch (Throwable $e) {
    jsonError($e->getMessage(), 500);
}
