<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/config/database.php';
require_once dirname(__DIR__) . '/includes/security.php';

startSecureSession();
$action = $_GET['action'] ?? '';
$pdo = getDb();

if ($action === 'csrf') {
    jsonResponse(['csrf_token' => getCsrfToken()]);
}

if ($action === 'me') {
    if (empty($_SESSION['user_id'])) {
        jsonResponse(['user' => null]);
    }
    $stmt = $pdo->prepare('SELECT id, full_name, email FROM users WHERE id = ?');
    $stmt->execute([$_SESSION['user_id']]);
    jsonResponse(['user' => $stmt->fetch() ?: null]);
}

verifyCsrfHeader();
$body = getJsonBody();

if ($action === 'register') {
    $name = trim((string) ($body['full_name'] ?? ''));
    $email = strtolower(trim((string) ($body['email'] ?? '')));
    $pass = (string) ($body['password'] ?? '');

    if (strlen($name) < 2 || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($pass) < 8) {
        jsonError('Valid name, email, and password (min 8 chars) are required.');
    }

    $chk = $pdo->prepare('SELECT id FROM users WHERE email = ?');
    $chk->execute([$email]);
    if ($chk->fetch()) {
        jsonError('Email already registered.', 409);
    }

    $hash = password_hash($pass, PASSWORD_DEFAULT);
    $ins = $pdo->prepare('INSERT INTO users (full_name, email, password_hash) VALUES (?, ?, ?)');
    $ins->execute([$name, $email, $hash]);
    $userId = (int) $pdo->lastInsertId();

    $pdo->prepare('INSERT INTO user_settings (user_id) VALUES (?)')->execute([$userId]);
    $defaults = ['Groceries', 'Food and beverages', 'Household products', 'Personal care', 'Electronics', 'Clothing', 'Pharmacy', 'Cleaning products', 'Other'];
    $catIns = $pdo->prepare('INSERT INTO product_categories (user_id, name, is_default) VALUES (?, ?, 1)');
    foreach ($defaults as $cat) {
        $catIns->execute([$userId, $cat]);
    }

    session_regenerate_id(true);
    $_SESSION['user_id'] = $userId;
    jsonResponse(['user' => ['id' => $userId, 'full_name' => $name, 'email' => $email]], 201);
}

if ($action === 'login') {
    $email = strtolower(trim((string) ($body['email'] ?? '')));
    $pass = (string) ($body['password'] ?? '');
    $stmt = $pdo->prepare('SELECT id, full_name, email, password_hash FROM users WHERE email = ? LIMIT 1');
    $stmt->execute([$email]);
    $user = $stmt->fetch();
    if (!$user || !password_verify($pass, $user['password_hash'])) {
        jsonError('Invalid email or password.', 401);
    }
    session_regenerate_id(true);
    $_SESSION['user_id'] = (int) $user['id'];
    jsonResponse(['user' => ['id' => (int) $user['id'], 'full_name' => $user['full_name'], 'email' => $user['email']]]);
}

if ($action === 'logout') {
    $_SESSION = [];
    session_destroy();
    jsonResponse(['ok' => true]);
}

jsonError('Unknown auth action.', 404);
