<?php
declare(strict_types=1);

use HomelabLedger\Config\Database;
use HomelabLedger\Service\AuthService;
use HomelabLedger\Service\ServerService;
use HomelabLedger\Service\TokenService;

require dirname(__DIR__) . '/vendor/autoload.php';

$pdo = Database::connectForApiTests();
$auth = new AuthService($pdo, new TokenService(bin2hex(random_bytes(32))));
$credentials = ['email' => 'admin@homelab.example', 'password' => 'ledger-admin'];
$login = $auth->login($credentials);
$header = 'Bearer ' . $login['token'];
$actor = $auth->authenticate($header);
$servers = (new ServerService($pdo))->forActor($actor, fn() => $auth->authenticate($header, forUpdate: true));
$original = $servers->getById(1);
$pdo->beginTransaction();
try {
    // Simulate revocation after the request passed middleware but before its write.
    $auth->logoutEverywhere($header);
    $fresh = $auth->login($credentials);
    try {
        $auth->logoutEverywhere($header);
        throw new RuntimeException('A delayed logout revoked a newer session.');
    } catch (DomainException $error) {
        if ($error->getCode() !== 401) {
            throw $error;
        }
    }
    if ($auth->authenticate('Bearer ' . $fresh['token']) !== $fresh['user']) {
        throw new RuntimeException('The new session must remain unchanged.');
    }
    try {
        $servers->update(1, ['name' => 'Revoked edit'], $original['row_version']);
        throw new RuntimeException('A revoked session was able to edit a server.');
    } catch (DomainException $error) {
        if ($error->getCode() !== 401 || $servers->getById(1) !== $original) {
            throw $error;
        }
    }
} finally {
    $pdo->rollBack();
}
echo "PASS: revocation between authentication and write blocks the edit.\n";
