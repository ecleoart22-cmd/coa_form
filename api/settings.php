<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';

$pdo = getDb();
$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

if ($method === 'GET') {
    $stmt = $pdo->query('SELECT `setting_key`, `setting_value` FROM `app_settings`');
    $settings = ['entityName' => '', 'fundCluster' => ''];
    foreach ($stmt->fetchAll() as $row) {
        $settings[$row['setting_key']] = $row['setting_value'];
    }
    jsonResponse(200, ['ok' => true, 'settings' => $settings]);
}

if ($method === 'POST') {
    $body = readJsonBody();
    $allowed = ['entityName', 'fundCluster'];
    $stmt = $pdo->prepare(
        'INSERT INTO `app_settings` (`setting_key`, `setting_value`)
         VALUES (:k, :v)
         ON DUPLICATE KEY UPDATE `setting_value` = VALUES(`setting_value`)'
    );

    foreach ($allowed as $key) {
        if (array_key_exists($key, $body)) {
            $stmt->execute([
                ':k' => $key,
                ':v' => trim((string) $body[$key]),
            ]);
        }
    }

    jsonResponse(200, ['ok' => true, 'message' => 'Global defaults saved to MySQL.']);
}

jsonResponse(405, ['ok' => false, 'error' => 'Method not allowed.']);
