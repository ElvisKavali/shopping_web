<?php
declare(strict_types=1);

function startSecureSession(): void {
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    ini_set('session.use_strict_mode', '1');
    ini_set('session.cookie_httponly', '1');
    ini_set('session.cookie_samesite', 'Lax');
    session_start();
    if (empty($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
}

function getCsrfToken(): string {
    startSecureSession();
    return $_SESSION['csrf_token'];
}

function verifyCsrfHeader(): void {
    startSecureSession();
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    if (in_array($method, ['POST', 'PUT', 'PATCH', 'DELETE'], true)) {
        $headerToken = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
        $bodyToken = $_POST['csrf_token'] ?? '';
        $token = $headerToken !== '' ? $headerToken : $bodyToken;
        if ($token === '' || !hash_equals($_SESSION['csrf_token'] ?? '', $token)) {
            jsonError('Invalid or missing CSRF token.', 403);
        }
    }
}

function requireAuthUserId(): int {
    startSecureSession();
    if (empty($_SESSION['user_id'])) {
        jsonError('Authentication required.', 401);
    }
    return (int) $_SESSION['user_id'];
}

function jsonResponse(array $payload, int $status = 200): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit;
}

function jsonError(string $message, int $status = 400, array $extra = []): never {
    jsonResponse(array_merge(['error' => $message], $extra), $status);
}

function getJsonBody(): array {
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function normalizeText(string $text): string {
    $clean = strtolower(preg_replace('/[^a-z0-9\s.]/i', ' ', $text) ?? '');
    return trim(preg_replace('/\s+/', ' ', $clean) ?? '');
}

function normalizeUnit(string $unit): string {
    $u = strtolower(trim($unit));
    return match ($u) {
        'kg', 'kgs', 'kilogram', 'kilograms' => 'kg',
        'g', 'gm', 'gms', 'gram', 'grams' => 'g',
        'l', 'lt', 'ltr', 'ltrs', 'liter', 'liters', 'litre', 'litres' => 'l',
        'ml', 'mls', 'milliliter', 'milliliters' => 'ml',
        'pc', 'pcs', 'piece', 'pieces', 'ea', 'each' => 'pcs',
        'pack', 'packs', 'pkt', 'pkts', 'packet' => 'pack',
        default => $u,
    };
}
