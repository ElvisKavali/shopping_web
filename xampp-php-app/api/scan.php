<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/config/database.php';
require_once dirname(__DIR__) . '/includes/security.php';
require_once dirname(__DIR__) . '/includes/gemini_client.php';

$userId = requireAuthUserId();
verifyCsrfHeader();

if (empty($_FILES['receipt']) || $_FILES['receipt']['error'] !== UPLOAD_ERR_OK) {
    jsonError('Please upload a valid receipt image or PDF.');
}

$file = $_FILES['receipt'];
$maxBytes = (int) ($_ENV['UPLOAD_MAX_BYTES'] ?? 12582912);
if ($file['size'] > $maxBytes) {
    jsonError('File exceeds maximum allowed size (12 MB).');
}

$finfo = new finfo(FILEINFO_MIME_TYPE);
$mimeType = $finfo->file($file['tmp_name']) ?: '';
$allowed = [
    'image/jpeg'      => 'jpg',
    'image/png'       => 'png',
    'image/webp'      => 'webp',
    'application/pdf' => 'pdf',
];

if (!isset($allowed[$mimeType])) {
    jsonError('Unsupported file type. Upload JPG, PNG, WEBP, or PDF.');
}

$uploadDir = dirname(__DIR__) . '/uploads';
if (!is_dir($uploadDir)) {
    mkdir($uploadDir, 0750, true);
}

$binary = file_get_contents($file['tmp_name']);
if ($binary === false) {
    jsonError('Unable to read uploaded file.', 500);
}

$fileHash = hash('sha256', $binary);
$storedName = $userId . '_' . time() . '_' . bin2hex(random_bytes(6)) . '.' . $allowed[$mimeType];
$destPath = $uploadDir . DIRECTORY_SEPARATOR . $storedName;
if (!move_uploaded_file($file['tmp_name'], $destPath)) {
    file_put_contents($destPath, $binary);
}

try {
    $extracted = extractReceiptWithGemini($binary, $mimeType);
    $pdo = getDb();

    $dupStmt = $pdo->prepare('SELECT id, store_name, purchase_date FROM receipts WHERE user_id = ? AND file_hash = ? LIMIT 1');
    $dupStmt->execute([$userId, $fileHash]);
    $duplicate = $dupStmt->fetch() ?: null;

    jsonResponse([
        'extracted' => $extracted,
        'upload' => [
            'image_path' => $storedName,
            'image_mime' => $mimeType,
            'file_hash'  => $fileHash,
        ],
        'duplicate_warning' => $duplicate,
    ]);
} catch (Throwable $e) {
    jsonError($e->getMessage(), 500);
}
