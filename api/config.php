<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');

$local = __DIR__ . '/config.local.php';
$localCfg = (is_file($local) ? (require $local) : []);
if (!is_array($localCfg)) {
    $localCfg = [];
}

function cfg(string $key, string $default, array $localCfg): string
{
    if (array_key_exists($key, $localCfg) && $localCfg[$key] !== '') {
        return (string) $localCfg[$key];
    }
    $value = getenv($key);
    if ($value !== false && $value !== '') {
        return (string) $value;
    }
    return $default;
}

if (!defined('DB_HOST')) define('DB_HOST', cfg('DB_HOST', '127.0.0.1', $localCfg));
if (!defined('DB_PORT')) define('DB_PORT', cfg('DB_PORT', '3306', $localCfg));
if (!defined('DB_NAME')) define('DB_NAME', cfg('DB_NAME', 'coa_gam_system', $localCfg));
if (!defined('DB_USER')) define('DB_USER', cfg('DB_USER', 'root', $localCfg));
if (!defined('DB_PASS')) define('DB_PASS', array_key_exists('DB_PASS', $localCfg) ? (string) $localCfg['DB_PASS'] : (getenv('DB_PASS') !== false ? (string) getenv('DB_PASS') : ''));

function jsonResponse(int $statusCode, array $payload): void
{
    http_response_code($statusCode);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function readJsonBody(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        jsonResponse(400, ['ok' => false, 'error' => 'Invalid JSON request body.']);
    }
    return $decoded;
}

function ensureSchema(PDO $pdo): void
{
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS `users` (
            `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
            `full_name` VARCHAR(120) NOT NULL,
            `username` VARCHAR(191) NOT NULL,
            `password_hash` VARCHAR(255) NOT NULL,
            `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (`id`),
            UNIQUE KEY `uq_users_username` (`username`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS `form_records` (
            `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
            `user_id` INT UNSIGNED NULL DEFAULT NULL,
            `form_id` VARCHAR(32) NOT NULL,
            `appendix` VARCHAR(32) NOT NULL,
            `form_title` VARCHAR(120) NOT NULL,
            `record_label` VARCHAR(191) NOT NULL,
            `reference_no` VARCHAR(120) NULL,
            `entity_name` VARCHAR(191) NULL,
            `fund_cluster` VARCHAR(120) NULL,
            `payee_or_party` VARCHAR(191) NULL,
            `record_date` DATE NULL,
            `total_amount` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
            `form_data` JSON NOT NULL,
            `deleted_at` DATETIME NULL DEFAULT NULL,
            `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (`id`),
            KEY `idx_user_id` (`user_id`),
            KEY `idx_form_id` (`form_id`),
            KEY `idx_record_date` (`record_date`),
            KEY `idx_reference_no` (`reference_no`),
            KEY `idx_deleted_at` (`deleted_at`),
            KEY `idx_form_label` (`form_id`, `record_label`),
            CONSTRAINT `fk_form_records_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS `app_settings` (
            `setting_key` VARCHAR(64) NOT NULL,
            `setting_value` TEXT NOT NULL,
            `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (`setting_key`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );

    $hasUserId = $pdo->query("SHOW COLUMNS FROM `form_records` LIKE 'user_id'")->fetch();
    if (!$hasUserId) {
        $pdo->exec("ALTER TABLE `form_records` ADD COLUMN `user_id` INT UNSIGNED NULL DEFAULT NULL AFTER `id`, ADD KEY `idx_user_id` (`user_id`)");
    }

    $hasDeletedAt = $pdo->query("SHOW COLUMNS FROM `form_records` LIKE 'deleted_at'")->fetch();
    if (!$hasDeletedAt) {
        $pdo->exec(
            "ALTER TABLE `form_records`
             ADD COLUMN `deleted_at` DATETIME NULL DEFAULT NULL AFTER `form_data`,
             ADD KEY `idx_deleted_at` (`deleted_at`)"
        );
    }

    $userCol = $pdo->query("SHOW COLUMNS FROM `users` LIKE 'username'")->fetch();
    if ($userCol && stripos((string) ($userCol['Type'] ?? ''), 'varchar(40)') !== false) {
        $pdo->exec("ALTER TABLE `users` MODIFY COLUMN `username` VARCHAR(191) NOT NULL");
    }
}

function getDb(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $baseDsn = 'mysql:host=' . DB_HOST . ';port=' . DB_PORT . ';charset=utf8mb4';
    $options = [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ];

    try {
        $pdo = new PDO($baseDsn . ';dbname=' . DB_NAME, DB_USER, DB_PASS, $options);
    } catch (Throwable $e) {
        try {
            $bootstrapPdo = new PDO($baseDsn, DB_USER, DB_PASS, $options);
            $dbName = str_replace('`', '``', DB_NAME);
            $bootstrapPdo->exec(
                "CREATE DATABASE IF NOT EXISTS `{$dbName}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
            );
            $pdo = new PDO($baseDsn . ';dbname=' . DB_NAME, DB_USER, DB_PASS, $options);
        } catch (Throwable $inner) {
            jsonResponse(500, [
                'ok' => false,
                'error' => 'Database connection failed.',
                'details' => $inner->getMessage(),
            ]);
        }
    }

    ensureSchema($pdo);

    return $pdo;
}
