<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';

$pdo = getDb();
$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
if ($method === 'POST' && isset($_GET['_method'])) {
    $method = strtoupper((string) $_GET['_method']);
}

function normalizeDecimal($val): float
{
    if ($val === null || $val === '') {
        return 0.0;
    }
    $cleaned = preg_replace('/[^0-9.\-]/', '', (string) $val);
    return is_numeric($cleaned) ? (float) $cleaned : 0.0;
}

function extractMetadata(array $payload): array
{
    $data = is_array($payload['data'] ?? null) ? $payload['data'] : [];
    $formId = trim((string) ($payload['form_id'] ?? ''));
    $appendix = trim((string) ($payload['appendix'] ?? ''));
    $formTitle = trim((string) ($payload['form_title'] ?? ''));
    $recordLabel = trim((string) ($payload['record_label'] ?? ''));

    $entityName = trim((string) ($payload['entity_name'] ?? ($data['entityName'] ?? '')));
    $fundCluster = trim((string) ($payload['fund_cluster'] ?? ($data['fundCluster'] ?? '')));

    $referenceNo = trim((string) ($payload['reference_no'] ?? (
        $data['reportNo'] ??
        $data['poNo'] ??
        $data['prNo'] ??
        $data['dvNo'] ??
        $data['jevNo'] ??
        $data['serialNo'] ??
        $data['uacsCode'] ??
        $data['glCode'] ??
        $data['itemCode'] ??
        $data['stockNo'] ??
        ''
    )));

    $payeeOrParty = trim((string) ($payload['payee_or_party'] ?? (
        $data['supplier'] ??
        $data['payee'] ??
        $data['claimantName'] ??
        $data['accountTitle'] ??
        $data['accountOf'] ??
        $data['officeSection'] ??
        $data['item'] ??
        $data['certifierName'] ??
        ''
    )));

    $recordDate = trim((string) ($payload['record_date'] ?? (
        $data['date'] ??
        $data['periodCovered'] ??
        ''
    )));

    $totalAmount = normalizeDecimal($payload['total_amount'] ?? (
        $data['grandTotal'] ??
        $data['totalAmount'] ??
        $data['amountDue'] ??
        $data['totalSpent'] ??
        $data['totalDebit'] ??
        $data['endingBalance'] ??
        0
    ));

    if ($recordLabel === '') {
        $parts = array_filter([$appendix ?: $formId, $referenceNo, $payeeOrParty]);
        $recordLabel = $parts ? implode(' — ', $parts) : ($formTitle ?: 'Untitled Form');
    }

    return [
        'form_id'        => mb_substr($formId, 0, 32),
        'appendix'       => mb_substr($appendix, 0, 32),
        'form_title'     => mb_substr($formTitle, 0, 120),
        'record_label'   => mb_substr($recordLabel, 0, 191),
        'reference_no'   => mb_substr($referenceNo, 0, 100),
        'entity_name'    => mb_substr($entityName, 0, 191),
        'fund_cluster'   => mb_substr($fundCluster, 0, 120),
        'payee_or_party' => mb_substr($payeeOrParty, 0, 191),
        'record_date'    => mb_substr($recordDate, 0, 64),
        'total_amount'   => $totalAmount,
        'form_data'      => json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
    ];
}

if ($method === 'GET') {
    if (isset($_GET['id']) && $_GET['id'] !== '') {
        $id = (int) $_GET['id'];
        $stmt = $pdo->prepare('SELECT * FROM `form_records` WHERE `id` = :id LIMIT 1');
        $stmt->execute([':id' => $id]);
        $row = $stmt->fetch();
        if (!$row) {
            jsonResponse(404, ['ok' => false, 'error' => 'Record not found.']);
        }
        $row['data'] = json_decode((string) $row['form_data'], true) ?: [];
        unset($row['form_data']);
        jsonResponse(200, ['ok' => true, 'record' => $row]);
    }

    $q = trim((string) ($_GET['q'] ?? ''));
    $formId = trim((string) ($_GET['form_id'] ?? ''));
    $status = trim((string) ($_GET['status'] ?? 'active'));

    $where = [];
    $params = [];

    if ($status === 'deleted') {
        $where[] = '`deleted_at` IS NOT NULL';
    } elseif ($status !== 'all') {
        $where[] = '`deleted_at` IS NULL';
    }

    if ($formId !== '') {
        $where[] = '`form_id` = :form_id';
        $params[':form_id'] = $formId;
    }

    if ($q !== '') {
        $like = '%' . $q . '%';
        $searchParts = [
            '`record_label` LIKE :q1',
            '`reference_no` LIKE :q2',
            '`entity_name` LIKE :q3',
            '`payee_or_party` LIKE :q4',
            '`appendix` LIKE :q5',
            '`form_data` LIKE :q6',
            '`form_title` LIKE :q7',
            '`fund_cluster` LIKE :q8',
            '`record_date` LIKE :q9',
        ];
        $params[':q1'] = $like;
        $params[':q2'] = $like;
        $params[':q3'] = $like;
        $params[':q4'] = $like;
        $params[':q5'] = $like;
        $params[':q6'] = $like;
        $params[':q7'] = $like;
        $params[':q8'] = $like;
        $params[':q9'] = $like;

        // Amount / payment search: accept "8000", "8,000", "8,000.00", or "₱8,000.00".
        $amountText = preg_match('/^[0-9.,\s₱]+$/u', $q) ? preg_replace('/[^0-9.]/', '', $q) : '';
        if ($amountText !== '') {
            $amountLike = '%' . $amountText . '%';
            $searchParts[] = 'REPLACE(`form_data`, ",", "") LIKE :q10';
            $searchParts[] = 'CAST(`total_amount` AS CHAR) LIKE :q11';
            $params[':q10'] = $amountLike;
            $params[':q11'] = $amountLike;
        }
        $where[] = '(' . implode(' OR ', $searchParts) . ')';
    }

    $sql = 'SELECT `id`, `form_id`, `appendix`, `form_title`, `record_label`, `reference_no`, `entity_name`, `fund_cluster`, `payee_or_party`, `record_date`, `total_amount`, `deleted_at`, `created_at`, `updated_at`
            FROM `form_records`';
    if ($where) {
        $sql .= ' WHERE ' . implode(' AND ', $where);
    }
    $sql .= ' ORDER BY `updated_at` DESC, `id` DESC LIMIT 200';

    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    $rows = $stmt->fetchAll();

    jsonResponse(200, ['ok' => true, 'records' => $rows, 'count' => count($rows)]);
}

if ($method === 'POST') {
    if (isset($_GET['restore'])) {
        $id = (int) $_GET['restore'];
        if ($id <= 0) {
            jsonResponse(400, ['ok' => false, 'error' => 'Valid record id is required for restore.']);
        }

        $stmt = $pdo->prepare('UPDATE `form_records` SET `deleted_at` = NULL WHERE `id` = :id AND `deleted_at` IS NOT NULL');
        $stmt->execute([':id' => $id]);

        if ($stmt->rowCount() === 0) {
            $check = $pdo->prepare('SELECT `id` FROM `form_records` WHERE `id` = :id');
            $check->execute([':id' => $id]);
            if (!$check->fetch()) {
                jsonResponse(404, ['ok' => false, 'error' => 'Record not found in Recently Deleted.']);
            }
        }

        jsonResponse(200, ['ok' => true, 'id' => $id, 'message' => 'Restored from Recently Deleted.']);
    }

    $payload = readJsonBody();
    $meta = extractMetadata($payload);
    if ($meta['form_id'] === '') {
        jsonResponse(400, ['ok' => false, 'error' => 'form_id is required.']);
    }

    $stmt = $pdo->prepare(
        'INSERT INTO `form_records`
            (`form_id`, `appendix`, `form_title`, `record_label`, `reference_no`, `entity_name`, `fund_cluster`, `payee_or_party`, `record_date`, `total_amount`, `form_data`)
         VALUES
            (:form_id, :appendix, :form_title, :record_label, :reference_no, :entity_name, :fund_cluster, :payee_or_party, :record_date, :total_amount, :form_data)'
    );
    $stmt->execute($meta);
    $newId = (int) $pdo->lastInsertId();

    jsonResponse(201, ['ok' => true, 'id' => $newId, 'message' => 'Saved to MySQL (coa_gam_system).']);
}

if ($method === 'PUT') {
    $id = (int) ($_GET['id'] ?? 0);
    if ($id <= 0) {
        jsonResponse(400, ['ok' => false, 'error' => 'Valid record id is required for update.']);
    }

    $payload = readJsonBody();
    $meta = extractMetadata($payload);
    $meta['id'] = $id;

    $stmt = $pdo->prepare(
        'UPDATE `form_records`
         SET `form_id` = :form_id,
             `appendix` = :appendix,
             `form_title` = :form_title,
             `record_label` = :record_label,
             `reference_no` = :reference_no,
             `entity_name` = :entity_name,
             `fund_cluster` = :fund_cluster,
             `payee_or_party` = :payee_or_party,
             `record_date` = :record_date,
             `total_amount` = :total_amount,
             `form_data` = :form_data
         WHERE `id` = :id'
    );
    $stmt->execute($meta);

    if ($stmt->rowCount() === 0) {
        $check = $pdo->prepare('SELECT `id` FROM `form_records` WHERE `id` = :id');
        $check->execute([':id' => $id]);
        if (!$check->fetch()) {
            jsonResponse(404, ['ok' => false, 'error' => 'Record not found.']);
        }
    }

    jsonResponse(200, ['ok' => true, 'id' => $id, 'message' => 'Updated in MySQL (coa_gam_system).']);
}

if ($method === 'DELETE') {
    $id = (int) ($_GET['id'] ?? 0);
    if ($id <= 0) {
        jsonResponse(400, ['ok' => false, 'error' => 'Valid record id is required for delete.']);
    }

    $purge = isset($_GET['purge']) && $_GET['purge'] !== '' && $_GET['purge'] !== '0';

    if ($purge) {
        $stmt = $pdo->prepare('DELETE FROM `form_records` WHERE `id` = :id');
        $stmt->execute([':id' => $id]);
        if ($stmt->rowCount() === 0) {
            jsonResponse(404, ['ok' => false, 'error' => 'Record not found.']);
        }
        jsonResponse(200, ['ok' => true, 'id' => $id, 'message' => 'Permanently deleted from MySQL.']);
    }

    $stmt = $pdo->prepare('UPDATE `form_records` SET `deleted_at` = NOW() WHERE `id` = :id AND `deleted_at` IS NULL');
    $stmt->execute([':id' => $id]);

    if ($stmt->rowCount() === 0) {
        $check = $pdo->prepare('SELECT `id` FROM `form_records` WHERE `id` = :id');
        $check->execute([':id' => $id]);
        if (!$check->fetch()) {
            jsonResponse(404, ['ok' => false, 'error' => 'Record not found.']);
        }
    }

    jsonResponse(200, ['ok' => true, 'id' => $id, 'message' => 'Moved to Recently Deleted.']);
}

jsonResponse(405, ['ok' => false, 'error' => 'Method not allowed.']);
