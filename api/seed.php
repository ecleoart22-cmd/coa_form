<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';

$pdo = getDb();
$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

if ($method !== 'POST' && $method !== 'GET') {
    jsonResponse(405, ['ok' => false, 'error' => 'Method not allowed.']);
}

$body = $method === 'POST' ? readJsonBody() : [];
$records = is_array($body['records'] ?? null) ? $body['records'] : [];

if (empty($records)) {
    
    $sqlFile = __DIR__ . '/../sql/coa_gam_system.sql';
    $existing = (int) $pdo->query('SELECT COUNT(*) FROM `form_records`')->fetchColumn();
    if ($existing === 0 && is_file($sqlFile)) {
        $sql = file_get_contents($sqlFile);
        if ($sql !== false) {
            
            $statements = array_filter(array_map('trim', explode(";\n", str_replace("\r\n", "\n", $sql))));
            foreach ($statements as $stmtSql) {
                if (stripos($stmtSql, 'INSERT INTO') === 0) {
                    $pdo->exec($stmtSql);
                }
            }
        }
    }
    $count = (int) $pdo->query('SELECT COUNT(*) FROM `form_records`')->fetchColumn();
    jsonResponse(200, ['ok' => true, 'inserted' => $count, 'total_records' => $count]);
}

$checkStmt = $pdo->prepare('SELECT `id` FROM `form_records` WHERE `form_id` = :fid AND `record_label` = :lbl LIMIT 1');
$insertStmt = $pdo->prepare(
    'INSERT INTO `form_records`
        (`form_id`, `appendix`, `form_title`, `record_label`, `reference_no`, `entity_name`, `fund_cluster`, `payee_or_party`, `record_date`, `total_amount`, `form_data`)
     VALUES
        (:form_id, :appendix, :form_title, :record_label, :reference_no, :entity_name, :fund_cluster, :payee_or_party, :record_date, :total_amount, :form_data)'
);

$inserted = 0;
foreach ($records as $rec) {
    $formId = trim((string) ($rec['form_id'] ?? ''));
    $label = trim((string) ($rec['record_label'] ?? ''));
    if ($formId === '' || $label === '') {
        continue;
    }
    $checkStmt->execute([':fid' => $formId, ':lbl' => $label]);
    if ($checkStmt->fetch()) {
        continue;
    }

    $data = is_array($rec['data'] ?? null) ? $rec['data'] : [];
    $amtRaw = preg_replace('/[^0-9.\-]/', '', (string) ($rec['total_amount'] ?? '0'));
    $amt = is_numeric($amtRaw) ? (float) $amtRaw : 0.0;

    $insertStmt->execute([
        ':form_id'        => mb_substr($formId, 0, 32),
        ':appendix'       => mb_substr((string) ($rec['appendix'] ?? ''), 0, 32),
        ':form_title'     => mb_substr((string) ($rec['form_title'] ?? ''), 0, 120),
        ':record_label'   => mb_substr($label, 0, 191),
        ':reference_no'   => mb_substr((string) ($rec['reference_no'] ?? ''), 0, 100),
        ':entity_name'    => mb_substr((string) ($rec['entity_name'] ?? ''), 0, 191),
        ':fund_cluster'   => mb_substr((string) ($rec['fund_cluster'] ?? ''), 0, 120),
        ':payee_or_party' => mb_substr((string) ($rec['payee_or_party'] ?? ''), 0, 191),
        ':record_date'    => mb_substr((string) ($rec['record_date'] ?? ''), 0, 64),
        ':total_amount'   => $amt,
        ':form_data'      => json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
    ]);
    $inserted++;
}

$total = (int) $pdo->query('SELECT COUNT(*) FROM `form_records`')->fetchColumn();
jsonResponse(200, ['ok' => true, 'inserted' => $inserted, 'total_records' => $total]);
