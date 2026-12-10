<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/auth_helpers.php';

$pdo = getDb();
startAppSession();
$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

if ($method === 'GET') {
    $user = currentAuthUser();
    jsonResponse(200, [
        'ok' => true,
        'authenticated' => $user !== null,
        'user' => $user,
    ]);
}

if ($method === 'POST') {
    $body = readJsonBody();
    $action = trim((string) ($body['action'] ?? ''));

    if ($action === 'register') {
        $fullName = trim((string) ($body['full_name'] ?? ''));
        $username = strtolower(trim((string) ($body['username'] ?? ($body['email'] ?? ''))));
        $password = (string) ($body['password'] ?? '');

        if ($fullName === '' || $username === '' || $password === '') {
            jsonResponse(400, ['ok' => false, 'error' => 'Full name, Gmail address, and password are required.']);
        }
        if (!filter_var($username, FILTER_VALIDATE_EMAIL) || !preg_match('/@gmail\.com$/i', $username)) {
            jsonResponse(400, ['ok' => false, 'error' => 'Please use a valid @gmail.com email address.']);
        }
        if (strlen($password) < 6) {
            jsonResponse(400, ['ok' => false, 'error' => 'Password must be at least 6 characters.']);
        }

        $check = $pdo->prepare('SELECT id FROM users WHERE username = :u LIMIT 1');
        $check->execute([':u' => $username]);
        if ($check->fetch()) {
            jsonResponse(409, ['ok' => false, 'error' => 'This Gmail account is already registered.']);
        }

        $hash = password_hash($password, PASSWORD_DEFAULT);
        $stmt = $pdo->prepare('INSERT INTO users (full_name, username, password_hash) VALUES (:n, :u, :p)');
        $stmt->execute([':n' => $fullName, ':u' => $username, ':p' => $hash]);
        $id = (int) $pdo->lastInsertId();

        $_SESSION['auth_user'] = [
            'id' => $id,
            'username' => $username,
            'full_name' => $fullName,
        ];

        jsonResponse(201, [
            'ok' => true,
            'message' => 'Account created.',
            'user' => ['id' => $id, 'username' => $username, 'fullName' => $fullName],
        ]);
    }

    if ($action === 'login') {
        $username = strtolower(trim((string) ($body['username'] ?? ($body['email'] ?? ''))));
        $password = (string) ($body['password'] ?? '');

        if ($username === '' || $password === '') {
            jsonResponse(400, ['ok' => false, 'error' => 'Gmail address and password are required.']);
        }

        $stmt = $pdo->prepare('SELECT id, full_name, username, password_hash FROM users WHERE username = :u LIMIT 1');
        $stmt->execute([':u' => $username]);
        $row = $stmt->fetch();

        if (!$row || !password_verify($password, (string) $row['password_hash'])) {
            jsonResponse(401, ['ok' => false, 'error' => 'Invalid Gmail or password.']);
        }

        $_SESSION['auth_user'] = [
            'id' => (int) $row['id'],
            'username' => (string) $row['username'],
            'full_name' => (string) $row['full_name'],
        ];

        jsonResponse(200, [
            'ok' => true,
            'message' => 'Signed in.',
            'user' => [
                'id' => (int) $row['id'],
                'username' => (string) $row['username'],
                'fullName' => (string) $row['full_name'],
            ],
        ]);
    }

    if ($action === 'logout') {
        $_SESSION = [];
        if (ini_get('session.use_cookies')) {
            $params = session_get_cookie_params();
            setcookie(session_name(), '', time() - 42000, $params['path'], $params['domain'], (bool) $params['secure'], (bool) $params['httponly']);
        }
        session_destroy();
        jsonResponse(200, ['ok' => true, 'message' => 'Signed out.']);
    }

    jsonResponse(400, ['ok' => false, 'error' => 'Invalid auth action.']);
}

jsonResponse(405, ['ok' => false, 'error' => 'Method not allowed.']);
