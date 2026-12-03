<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/config/database.php';
require_once dirname(__DIR__) . '/includes/security.php';
require_once dirname(__DIR__) . '/includes/pricing_engine.php';

$userId = requireAuthUserId();
$pdo = getDb();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    $stmt = $pdo->prepare(
        'SELECT r.*, COUNT(ri.id) AS item_count
         FROM receipts r
         LEFT JOIN receipt_items ri ON ri.receipt_id = r.id
         WHERE r.user_id = ?
         GROUP BY r.id
         ORDER BY r.purchase_date DESC, r.id DESC'
    );
    $stmt->execute([$userId]);
    jsonResponse(['receipts' => $stmt->fetchAll()]);
}

verifyCsrfHeader();

if ($method === 'POST') {
    $body = getJsonBody();
    try {
        $result = saveReceiptAndComparePhp($pdo, $userId, $body);
        jsonResponse($result, 201);
    } catch (Throwable $e) {
        jsonError($e->getMessage(), 400);
    }
}

if ($method === 'DELETE') {
    $id = (int) ($_GET['id'] ?? 0);
    $stmt = $pdo->prepare('DELETE FROM receipts WHERE id = ? AND user_id = ?');
    $stmt->execute([$id, $userId]);
    jsonResponse(['ok' => true]);
}

jsonError('Method not allowed.', 405);
