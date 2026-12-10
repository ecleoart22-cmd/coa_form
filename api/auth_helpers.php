<?php
declare(strict_types=1);

function startAppSession(): void
{
    if (session_status() !== PHP_SESSION_ACTIVE) {
        session_start();
    }
}

function currentAuthUser(): ?array
{
    startAppSession();
    $user = $_SESSION['auth_user'] ?? null;
    if (!is_array($user) || empty($user['id']) || empty($user['username'])) {
        return null;
    }
    return [
        'id' => (int) $user['id'],
        'username' => (string) $user['username'],
        'fullName' => (string) ($user['full_name'] ?? ''),
    ];
}

function requireAuth(): array
{
    $user = currentAuthUser();
    if (!$user) {
        jsonResponse(401, ['ok' => false, 'error' => 'Please sign in to continue.', 'auth' => false]);
    }
    return $user;
}
