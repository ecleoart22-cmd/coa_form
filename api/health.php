<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';

$pdo = getDb();
$count = (int) $pdo->query('SELECT COUNT(*) FROM `form_records`')->fetchColumn();

jsonResponse(200, [
    'ok'       => true,
    'database' => DB_NAME,
    'records'  => $count,
]);
