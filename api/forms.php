<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/auth_helpers.php';

$pdo = getDb();
$user = requireAuth();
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

    $referenceNo = trim((string) ($payload['reference_no'] ?? ($data['poNo'] ?? ($data['prNo'] ?? ($data['dvNo'] ?? ($data['orsNo'] ?? ($data['raodNo'] ?? ($data['rsspNo'] ?? ($data['rpcppeNo'] ?? ($data['iirusNo'] ?? ($data['parNo'] ?? ($data['icsNo'] ?? ($data['rpciNo'] ?? ($data['ptrNo'] ?? ($data['risNo'] ?? ($data['rsmmiNo'] ?? ($data['regNo'] ?? ($data['iarNo'] ?? ($data['reportNo'] ?? ($data['jevNo'] ?? ($data['serialNo'] ?? ($data['periodCovered'] ?? ''))))))))))))))))))))));
    $payeeOrParty = trim((string) ($payload['payee_or_party'] ?? ($data['payee'] ?? ($data['supplier'] ?? ($data['payeeOrCreditor'] ?? ($data['officerName'] ?? ($data['accountableOfficer'] ?? ($data['receivedFrom'] ?? ($data['receivedBy'] ?? ($data['agencyName'] ?? ''))))))))));

    $recordDate = trim((string) ($payload['record_date'] ?? ($data['date'] ?? ($data['poDate'] ?? ($data['prDate'] ?? ($data['dvDate'] ?? ($data['orsDate'] ?? ($data['dateAsAt'] ?? ($data['dateOfReport'] ?? ($data['dateDrawn'] ?? null))))))))));

    $totalAmount = normalizeDecimal($payload['total_amount'] ?? ($data['grandTotal'] ?? ($data['amountDue'] ?? ($data['totalAmount'] ?? ($data['totalDebit'] ?? ($data['receiptTotal'] ?? ($data['issueTotal'] ?? 0)))))));

    if ($recordDate === '') {
        $recordDate = null;
    }

    if ($recordLabel === '') {
        $recordLabel = $appendix !== '' ? $appendix . ' - Untitled' : 'Untitled Record';
    }

    return [
        'form_id' => $formId,
        'appendix' => $appendix,
        'form_title' => $formTitle,
        'record_label' => $recordLabel,
        'reference_no' => $referenceNo,
        'entity_name' => $entityName,
        'fund_cluster' => $fundCluster,
        'payee_or_party' => $payeeOrParty,
        'record_date' => $recordDate,
        'total_amount' => $totalAmount,
        'form_data' => json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
    ];
}

if ($method === 'GET') {
    $id = isset($_GET['id']) ? (int) $_GET['id'] : 0;
    if ($id > 0) {
        $stmt = $pdo->prepare('SELECT * FROM `form_records` WHERE `id` = :id AND (`user_id` = :uid OR `user_id` IS NULL) LIMIT 1');
        $stmt->execute([':id' => $id, ':uid' => $user['id']]);
        $row = $stmt->fetch();
        if (!$row) {
            jsonResponse(404, ['ok' => false, 'error' => 'Record not found.']);
        }
        $row['form_data'] = json_decode((string) $row['form_data'], true);
        jsonResponse(200, ['ok' => true, 'record' => $row]);
    }

    $q = trim((string) ($_GET['q'] ?? ''));
    $formId = trim((string) ($_GET['form_id'] ?? ''));
    $status = trim((string) ($_GET['status'] ?? 'active'));

    $where = ['`user_id` = :uid'];
    $params = [':uid' => $user['id']];

    if ($status === 'deleted') {
        $where[] = '`deleted_at` IS NOT NULL';
    } elseif ($status !== 'all') {
        $where[] = '`deleted_at` IS NULL';
    }

    if ($q !== '') {
        $qNorm = strtolower(trim(preg_replace('/[,\s₱PHPphp]+/', '', $q)));
        $qAmount = is_numeric($qNorm) ? $qNorm : '';
        $where[] = '(
            `record_label` LIKE :q
            OR `reference_no` LIKE :q
            OR `entity_name` LIKE :q
            OR `payee_or_party` LIKE :q
            OR `appendix` LIKE :q
            OR `form_data` LIKE :q
            OR `form_title` LIKE :q
            OR `fund_cluster` LIKE :q
            OR `record_date` LIKE :q
            OR CAST(`total_amount` AS CHAR) LIKE :q
            OR REPLACE(REPLACE(REPLACE(REPLACE(CAST(`total_amount` AS CHAR), ",", ""), " ", ""), "₱", ""), "PHP", "") LIKE :qNorm
            OR REPLACE(REPLACE(REPLACE(REPLACE(`form_data`, ",", ""), " ", ""), "₱", ""), "PHP", "") LIKE :qNorm' .
            ($qAmount !== '' ? ' OR `total_amount` = :qAmount' : '') .
        ')';
        $params[':q'] = '%' . $q . '%';
        $params[':qNorm'] = '%' . $qNorm . '%';
        if ($qAmount !== '') {
            $params[':qAmount'] = $qAmount;
        }
    }

    if ($formId !== '') {
        $where[] = '`form_id` = :form_id';
        $params[':form_id'] = $formId;
    }

    $sql = 'SELECT `id`, `form_id`, `appendix`, `form_title`, `record_label`, `reference_no`, `entity_name`, `fund_cluster`, `payee_or_party`, `record_date`, `total_amount`, `deleted_at`, `created_at`, `updated_at`
            FROM `form_records`';
    if (!empty($where)) {
        $sql .= ' WHERE ' . implode(' AND ', $where);
    }
    $sql .= ' ORDER BY `updated_at` DESC, `id` DESC LIMIT 500';

    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    $rows = $stmt->fetchAll();

    jsonResponse(200, [
        'ok' => true,
        'count' => count($rows),
        'records' => $rows,
    ]);
}

if ($method === 'POST') {
    if (isset($_GET['restore'])) {
        $id = (int) $_GET['restore'];
        if ($id <= 0) {
            jsonResponse(400, ['ok' => false, 'error' => 'Valid record id is required for restore.']);
        }

        $stmt = $pdo->prepare('UPDATE `form_records` SET `deleted_at` = NULL WHERE `id` = :id AND (`user_id` = :uid OR `user_id` IS NULL) AND `deleted_at` IS NOT NULL');
        $stmt->execute([':id' => $id, ':uid' => $user['id']]);

        if ($stmt->rowCount() === 0) {
            $check = $pdo->prepare('SELECT `id` FROM `form_records` WHERE `id` = :id AND (`user_id` = :uid OR `user_id` IS NULL)');
            $check->execute([':id' => $id, ':uid' => $user['id']]);
            if (!$check->fetch()) {
                jsonResponse(404, ['ok' => false, 'error' => 'Record not found in Recently Deleted.']);
            }
        }

        jsonResponse(200, ['ok' => true, 'id' => $id, 'message' => 'Restored from Recently Deleted.']);
    }

    $payload = readJsonBody();
    $meta = extractMetadata($payload);

    if ($meta['form_id'] === '' || $meta['appendix'] === '' || $meta['form_title'] === '') {
        jsonResponse(400, ['ok' => false, 'error' => 'Missing form metadata (form_id, appendix, form_title).']);
    }

    $stmt = $pdo->prepare(
        'INSERT INTO `form_records`
            (`user_id`, `form_id`, `appendix`, `form_title`, `record_label`, `reference_no`, `entity_name`, `fund_cluster`, `payee_or_party`, `record_date`, `total_amount`, `form_data`)
         VALUES
            (:user_id, :form_id, :appendix, :form_title, :record_label, :reference_no, :entity_name, :fund_cluster, :payee_or_party, :record_date, :total_amount, :form_data)'
    );
    $stmt->execute([':user_id' => $user['id']] + $meta);
    $id = (int) $pdo->lastInsertId();

    jsonResponse(201, ['ok' => true, 'id' => $id, 'message' => 'Saved to MySQL (coa_gam_system.form_records).']);
}

if ($method === 'PUT') {
    $id = (int) ($_GET['id'] ?? 0);
    if ($id <= 0) {
        jsonResponse(400, ['ok' => false, 'error' => 'Valid record id is required for update.']);
    }

    $payload = readJsonBody();
    $meta = extractMetadata($payload);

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
             `form_data` = :form_data,
             `deleted_at` = NULL
         WHERE `id` = :id AND (`user_id` = :uid OR `user_id` IS NULL)'
    );
    $stmt->execute($meta + [':id' => $id, ':uid' => $user['id']]);

    jsonResponse(200, ['ok' => true, 'id' => $id, 'message' => 'Updated in MySQL.']);
}

if ($method === 'DELETE') {
    $id = (int) ($_GET['id'] ?? 0);
    if ($id <= 0) {
        jsonResponse(400, ['ok' => false, 'error' => 'Valid record id is required for delete.']);
    }

    $purge = isset($_GET['purge']) && $_GET['purge'] !== '' && $_GET['purge'] !== '0';

    if ($purge) {
        $stmt = $pdo->prepare('DELETE FROM `form_records` WHERE `id` = :id AND (`user_id` = :uid OR `user_id` IS NULL)');
        $stmt->execute([':id' => $id, ':uid' => $user['id']]);
        if ($stmt->rowCount() === 0) {
            jsonResponse(404, ['ok' => false, 'error' => 'Record not found.']);
        }
        jsonResponse(200, ['ok' => true, 'id' => $id, 'message' => 'Permanently deleted from MySQL.']);
    }

    $stmt = $pdo->prepare('UPDATE `form_records` SET `deleted_at` = NOW() WHERE `id` = :id AND (`user_id` = :uid OR `user_id` IS NULL) AND `deleted_at` IS NULL');
    $stmt->execute([':id' => $id, ':uid' => $user['id']]);

    if ($stmt->rowCount() === 0) {
        $check = $pdo->prepare('SELECT `id` FROM `form_records` WHERE `id` = :id AND (`user_id` = :uid OR `user_id` IS NULL)');
        $check->execute([':id' => $id, ':uid' => $user['id']]);
        if (!$check->fetch()) {
            jsonResponse(404, ['ok' => false, 'error' => 'Record not found.']);
        }
    }

    jsonResponse(200, ['ok' => true, 'id' => $id, 'message' => 'Moved to Recently Deleted.']);
}

jsonResponse(405, ['ok' => false, 'error' => 'Method not allowed. Use GET, POST, PUT, DELETE.']);
