<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/config/env.php';

function callGeminiApi(array $contents, ?string $systemInstruction = null, bool $jsonMode = false): string {
    $apiKey = $_ENV['GEMINI_API_KEY'] ?? '';
    $model = $_ENV['GEMINI_MODEL'] ?? 'gemini-2.5-flash';

    if ($apiKey === '' || $apiKey === 'your_gemini_api_key_here') {
        throw new RuntimeException('GEMINI_API_KEY is not configured in .env');
    }

    $url = "https://generativelanguage.googleapis.com/v1beta/models/{$model}:generateContent?key=" . urlencode($apiKey);

    $payload = ['contents' => $contents];
    if ($systemInstruction !== null) {
        $payload['systemInstruction'] = ['parts' => [['text' => $systemInstruction]]];
    }
    if ($jsonMode) {
        $payload['generationConfig'] = ['responseMimeType' => 'application/json'];
    }

    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_POST           => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER     => ['Content-Type: application/json'],
        CURLOPT_POSTFIELDS     => json_encode($payload),
        CURLOPT_TIMEOUT        => 60,
    ]);

    $raw = curl_exec($ch);
    $httpCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $curlErr = curl_error($ch);
    curl_close($ch);

    if ($raw === false || $curlErr !== '') {
        throw new RuntimeException('Gemini API network error: ' . $curlErr);
    }
    if ($httpCode >= 400) {
        throw new RuntimeException("Gemini API error ({$httpCode}): " . $raw);
    }

    $data = json_decode($raw, true);
    $text = $data['candidates'][0]['content']['parts'][0]['text'] ?? '';
    if ($text === '') {
        throw new RuntimeException('Empty response received from Gemini Vision API.');
    }
    return $text;
}

function extractReceiptWithGemini(string $binaryData, string $mimeType): array {
    $prompt = <<<PROMPT
Analyze this shopping receipt image or PDF and return valid JSON with this exact structure:
{
  "store": "Store Name",
  "store_type": "Supermarket",
  "date": "YYYY-MM-DD",
  "time": "HH:MM",
  "receipt_number": "",
  "currency": "KES",
  "payment_method": "",
  "subtotal": 0,
  "discount_total": 0,
  "tax_total": 0,
  "total": 0,
  "confidence_notes": "",
  "items": [
    {
      "raw_name": "exact text",
      "canonical_name": "Clean Product Name + Size",
      "brand": "",
      "category": "Groceries",
      "size_value": null,
      "unit": "",
      "quantity": 1,
      "unit_price": 0,
      "discount": 0,
      "total_price": 0,
      "is_promotion": false
    }
  ]
}
Categories allowed: Groceries, Food and beverages, Household products, Personal care, Electronics, Clothing, Pharmacy, Cleaning products, Other.
PROMPT;

    $contents = [[
        'parts' => [
            [
                'inline_data' => [
                    'mime_type' => $mimeType,
                    'data' => base64_encode($binaryData),
                ],
            ],
            ['text' => $prompt],
        ],
    ]];

    $jsonStr = callGeminiApi($contents, null, true);
    $decoded = json_decode($jsonStr, true);
    if (!is_array($decoded)) {
        throw new RuntimeException('AI returned malformed JSON.');
    }
    return $decoded;
}

function askShoppingAnalystPhp(string $question, array $dbSnapshot): string {
    $system = "You are LedgerLens Shopping Analyst. Answer ONLY from the user's verified MySQL shopping records JSON provided. Never invent prices, dates, or stores. Cite exact dates and stores.";
    $prompt = "DATABASE SNAPSHOT:\n" . json_encode($dbSnapshot) . "\n\nUSER QUESTION:\n" . $question;
    return callGeminiApi([['parts' => [['text' => $prompt]]]], $system, false);
}
