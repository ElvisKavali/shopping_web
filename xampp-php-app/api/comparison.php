<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/config/database.php';
require_once dirname(__DIR__) . '/includes/security.php';

$userId = requireAuthUserId();
$pdo = getDb();

$stmt = $pdo->prepare(
    'SELECT p.id AS product_id, p.name AS product_name, s.name AS store_name, ph.unit_price, ph.recorded_date, ph.currency
     FROM price_history ph
     JOIN products p ON p.id = ph.product_id
     JOIN stores s ON s.id = ph.store_id
     WHERE ph.user_id = ?
     ORDER BY ph.recorded_date DESC, ph.id DESC'
);
$stmt->execute([$userId]);
$rows = $stmt->fetchAll();

$stores = [];
$products = [];
foreach ($rows as $r) {
    $stores[$r['store_name']] = true;
    $pid = (int) $r['product_id'];
    if (!isset($products[$pid])) {
        $products[$pid] = [
            'product_id'   => $pid,
            'product_name' => $r['product_name'],
            'currency'     => $r['currency'],
            'stores'       => [],
        ];
    }
    if (!isset($products[$pid]['stores'][$r['store_name']])) {
        $products[$pid]['stores'][$r['store_name']] = [
            'price' => (float) $r['unit_price'],
            'date'  => $r['recorded_date'],
        ];
    }
}

jsonResponse([
    'stores'   => array_keys($stores),
    'products' => array_values($products),
]);
