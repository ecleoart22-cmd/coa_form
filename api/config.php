<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');

const DB_HOST = '127.0.0.1';
const DB_PORT = '3306';
const DB_NAME = 'coa_gam_system';
const DB_USER = 'root';
const DB_PASS = '';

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
        "CREATE TABLE IF NOT EXISTS `form_records` (
            `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
            `form_id` VARCHAR(32) NOT NULL,
            `appendix` VARCHAR(32) NOT NULL,
            `form_title` VARCHAR(120) NOT NULL,
            `record_label` VARCHAR(191) NOT NULL,
            `reference_no` VARCHAR(100) NOT NULL DEFAULT '',
            `entity_name` VARCHAR(191) NOT NULL DEFAULT '',
            `fund_cluster` VARCHAR(120) NOT NULL DEFAULT '',
            `payee_or_party` VARCHAR(191) NOT NULL DEFAULT '',
            `record_date` VARCHAR(64) NOT NULL DEFAULT '',
            `total_amount` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
            `form_data` LONGTEXT NOT NULL,
            `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (`id`),
            KEY `idx_form_id` (`form_id`),
            KEY `idx_reference_no` (`reference_no`),
            KEY `idx_entity_name` (`entity_name`),
            KEY `idx_payee_or_party` (`payee_or_party`),
            KEY `idx_updated_at` (`updated_at`)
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

    $hasDeletedAt = $pdo->query("SHOW COLUMNS FROM `form_records` LIKE 'deleted_at'")->fetch();
    if (!$hasDeletedAt) {
        $pdo->exec(
            "ALTER TABLE `form_records`
             ADD COLUMN `deleted_at` DATETIME NULL DEFAULT NULL AFTER `form_data`,
             ADD KEY `idx_deleted_at` (`deleted_at`)"
        );
    }
}

function getDb(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $options = [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
    ];

    try {
        $dsn = sprintf('mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4', DB_HOST, DB_PORT, DB_NAME);
        $pdo = new PDO($dsn, DB_USER, DB_PASS, $options);
        ensureSchema($pdo);
        return $pdo;
    } catch (PDOException $e) {
        
        if ((string) $e->getCode() === '1049' || str_contains($e->getMessage(), 'Unknown database')) {
            try {
                $rootDsn = sprintf('mysql:host=%s;port=%s;charset=utf8mb4', DB_HOST, DB_PORT);
                $tmp = new PDO($rootDsn, DB_USER, DB_PASS, $options);
                $tmp->exec('CREATE DATABASE IF NOT EXISTS `' . DB_NAME . '` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
                $dsn = sprintf('mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4', DB_HOST, DB_PORT, DB_NAME);
                $pdo = new PDO($dsn, DB_USER, DB_PASS, $options);
                ensureSchema($pdo);
                return $pdo;
            } catch (PDOException $inner) {
                jsonResponse(500, [
                    'ok'    => false,
                    'error' => 'Failed to initialize MySQL database coa_gam_system: ' . $inner->getMessage(),
                ]);
            }
        }

        jsonResponse(500, [
            'ok'    => false,
            'error' => 'MySQL connection failed (is XAMPP MySQL running?): ' . $e->getMessage(),
        ]);
    }
}
