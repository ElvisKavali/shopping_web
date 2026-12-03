<?php
declare(strict_types=1);

require_once __DIR__ . '/security.php';

function getOrCreateStorePhp(PDO $pdo, int $userId, string $storeName, string $storeType = 'Supermarket'): int {
    $norm = normalizeText($storeName);
    $stmt = $pdo->prepare('SELECT id FROM stores WHERE user_id = ? AND normalized_name = ? LIMIT 1');
    $stmt->execute([$userId, $norm]);
    $row = $stmt->fetch();
    if ($row) {
        return (int) $row['id'];
    }
    $ins = $pdo->prepare('INSERT INTO stores (user_id, name, normalized_name, store_type) VALUES (?, ?, ?, ?)');
    $ins->execute([$userId, trim($storeName), $norm, $storeType]);
    return (int) $pdo->lastInsertId();
}

function getOrCreateCategoryPhp(PDO $pdo, int $userId, string $categoryName): int {
    $clean = trim($categoryName) !== '' ? trim($categoryName) : 'Other';
    $stmt = $pdo->prepare('SELECT id FROM product_categories WHERE user_id = ? AND LOWER(name) = LOWER(?) LIMIT 1');
    $stmt->execute([$userId, $clean]);
    $row = $stmt->fetch();
    if ($row) {
        return (int) $row['id'];
    }
    $ins = $pdo->prepare('INSERT INTO product_categories (user_id, name, is_default) VALUES (?, ?, 0)');
    $ins->execute([$userId, $clean]);
    return (int) $pdo->lastInsertId();
}

function saveReceiptAndComparePhp(PDO $pdo, int $userId, array $input): array {
    $storeName = trim((string) ($input['store_name'] ?? ''));
    $purchaseDate = trim((string) ($input['purchase_date'] ?? ''));
    $items = $input['items'] ?? [];
    if ($storeName === '' || $purchaseDate === '' || !is_array($items) || count($items) === 0) {
        throw new RuntimeException('Store name, purchase date, and items are required.');
    }

    $currency = strtoupper(trim((string) ($input['currency'] ?? 'KES')));
    $storeId = getOrCreateStorePhp($pdo, $userId, $storeName, (string) ($input['store_type'] ?? 'Supermarket'));

    $settingsStmt = $pdo->prepare('SELECT price_alert_threshold_pct FROM user_settings WHERE user_id = ?');
    $settingsStmt->execute([$userId]);
    $settings = $settingsStmt->fetch() ?: ['price_alert_threshold_pct' => 5.0];
    $threshold = (float) $settings['price_alert_threshold_pct'];

    $pdo->beginTransaction();
    try {
        $recStmt = $pdo->prepare(
            'INSERT INTO receipts (user_id, store_id, store_name, receipt_number, purchase_date, purchase_time, currency, subtotal, discount_total, tax_total, total_amount, payment_method, image_path, image_mime, file_hash, raw_ai_json, notes)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $recStmt->execute([
            $userId,
            $storeId,
            $storeName,
            trim((string) ($input['receipt_number'] ?? '')),
            $purchaseDate,
            trim((string) ($input['purchase_time'] ?? '')),
            $currency,
            (float) ($input['subtotal'] ?? 0),
            (float) ($input['discount_total'] ?? 0),
            (float) ($input['tax_total'] ?? 0),
            (float) ($input['total_amount'] ?? 0),
            trim((string) ($input['payment_method'] ?? '')),
            (string) ($input['image_path'] ?? ''),
            (string) ($input['image_mime'] ?? ''),
            (string) ($input['file_hash'] ?? ''),
            (string) ($input['raw_ai_json'] ?? ''),
            trim((string) ($input['notes'] ?? '')),
        ]);
        $receiptId = (int) $pdo->lastInsertId();

        $comparisons = [];
        $alertsCreated = 0;

        foreach ($items as $item) {
            $catId = getOrCreateCategoryPhp($pdo, $userId, (string) ($item['category'] ?? 'Groceries'));
            $canonName = trim((string) ($item['canonical_name'] ?? $item['raw_name'] ?? 'Item'));
            $normName = normalizeText($canonName);
            $unit = normalizeUnit((string) ($item['unit'] ?? ''));
            $sizeVal = isset($item['size_value']) && $item['size_value'] !== '' && $item['size_value'] !== null
                ? (float) $item['size_value']
                : null;

            $productId = !empty($item['matched_product_id']) ? (int) $item['matched_product_id'] : null;
            if ($productId === null) {
                $findProd = $pdo->prepare(
                    'SELECT id FROM products WHERE user_id = ? AND normalized_name = ? AND COALESCE(size_value, -1) = COALESCE(?, -1) AND unit = ? LIMIT 1'
                );
                $findProd->execute([$userId, $normName, $sizeVal, $unit]);
                $existingProd = $findProd->fetch();
                if ($existingProd) {
                    $productId = (int) $existingProd['id'];
                } else {
                    $insProd = $pdo->prepare(
                        'INSERT INTO products (user_id, name, normalized_name, brand, category_id, size_value, unit) VALUES (?, ?, ?, ?, ?, ?, ?)'
                    );
                    $insProd->execute([
                        $userId,
                        $canonName,
                        $normName,
                        trim((string) ($item['brand'] ?? '')),
                        $catId,
                        $sizeVal,
                        $unit,
                    ]);
                    $productId = (int) $pdo->lastInsertId();
                }
            }

            $qty = max(0.001, (float) ($item['quantity'] ?? 1));
            $totalPrice = (float) ($item['total_price'] ?? 0);
            $unitPrice = (float) ($item['unit_price'] ?? ($totalPrice / $qty));
            $isPromo = !empty($item['is_promotion']) ? 1 : 0;

            $prevStmt = $pdo->prepare(
                'SELECT ph.unit_price, ph.recorded_date, s.name AS store_name
                 FROM price_history ph
                 LEFT JOIN stores s ON s.id = ph.store_id
                 WHERE ph.user_id = ? AND ph.product_id = ? AND ph.recorded_date <= ?
                 ORDER BY ph.recorded_date DESC, ph.id DESC LIMIT 1'
            );
            $prevStmt->execute([$userId, $productId, $purchaseDate]);
            $prev = $prevStmt->fetch();

            $riStmt = $pdo->prepare(
                'INSERT INTO receipt_items (receipt_id, user_id, product_id, raw_name, quantity, unit_price, discount, total_price, is_promotion)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
            );
            $riStmt->execute([
                $receiptId,
                $userId,
                $productId,
                (string) ($item['raw_name'] ?? $canonName),
                $qty,
                $unitPrice,
                (float) ($item['discount'] ?? 0),
                $totalPrice,
                $isPromo,
            ]);
            $receiptItemId = (int) $pdo->lastInsertId();

            $phStmt = $pdo->prepare(
                'INSERT INTO price_history (user_id, product_id, store_id, receipt_id, receipt_item_id, unit_price, quantity, total_price, currency, is_promotion, recorded_date)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            );
            $phStmt->execute([$userId, $productId, $storeId, $receiptId, $receiptItemId, $unitPrice, $qty, $totalPrice, $currency, $isPromo, $purchaseDate]);

            if ($prev && (float) $prev['unit_price'] > 0) {
                $prevPrice = (float) $prev['unit_price'];
                $diff = round($unitPrice - $prevPrice, 2);
                $pct = round((($unitPrice - $prevPrice) / $prevPrice) * 100, 2);
                $status = abs($diff) < 0.01 ? 'unchanged' : ($diff > 0 ? 'increased' : 'decreased');

                if ($status === 'increased' && abs($pct) >= $threshold) {
                    $msg = "PRICE ALERT: The price of {$canonName} increased from {$currency} {$prevPrice} to {$currency} {$unitPrice} at {$storeName}. This is an increase of {$pct}% compared with your previous purchase on {$prev['recorded_date']}.";
                    $nStmt = $pdo->prepare(
                        'INSERT INTO notifications (user_id, type, title, message, product_id, receipt_id, store_id, old_price, new_price, pct_change)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                    );
                    $nStmt->execute([$userId, 'price_increase', "Price Increase: {$canonName}", $msg, $productId, $receiptId, $storeId, $prevPrice, $unitPrice, $pct]);
                    $alertsCreated++;
                } elseif ($status === 'decreased' && abs($pct) >= $threshold) {
                    $msg = "PRICE DROP: The price of {$canonName} decreased from {$currency} {$prevPrice} to {$currency} {$unitPrice} at {$storeName} ({$pct}%).";
                    $nStmt = $pdo->prepare(
                        'INSERT INTO notifications (user_id, type, title, message, product_id, receipt_id, store_id, old_price, new_price, pct_change)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                    );
                    $nStmt->execute([$userId, 'price_decrease', "Price Drop: {$canonName}", $msg, $productId, $receiptId, $storeId, $prevPrice, $unitPrice, $pct]);
                    $alertsCreated++;
                }

                $comparisons[] = [
                    'product_name' => $canonName,
                    'status' => $status,
                    'previous_price' => $prevPrice,
                    'current_price' => $unitPrice,
                    'difference' => $diff,
                    'percentage_change' => $pct,
                ];
            } else {
                $comparisons[] = [
                    'product_name' => $canonName,
                    'status' => 'first_record',
                    'previous_price' => null,
                    'current_price' => $unitPrice,
                    'difference' => null,
                    'percentage_change' => null,
                ];
            }
        }

        $pdo->commit();
        return [
            'receipt_id' => $receiptId,
            'comparisons' => $comparisons,
            'alerts_created' => $alertsCreated,
        ];
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
}
