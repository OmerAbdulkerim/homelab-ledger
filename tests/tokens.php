<?php
declare(strict_types=1);

use Firebase\JWT\JWT;
use HomelabLedger\Service\TokenService;

require dirname(__DIR__) . '/vendor/autoload.php';

$secret = bin2hex(random_bytes(32));
$tokens = new TokenService($secret);
$session = $tokens->issue(['id' => 5, 'token_version' => 3]);
$claims = $tokens->verify('Bearer ' . $session['token']);
if ($claims->sub !== '5' || $claims->ver !== 3 || $claims->exp - $claims->iat !== 3600) {
    throw new RuntimeException('Invalid session claims.');
}
$invalid = ['', 'invalid', 'Bearer ' . $session['token'] . 'x', 'Bearer bad.bad.bad'];
$now = time();
foreach ([
    ['iat' => $now - 3601, 'exp' => $now - 1],
    ['iat' => $now + 60, 'exp' => $now + 3660],
    ['exp' => $claims->iat + 3601],
    ['aud' => 'other'], ['iss' => 'other'], ['sub' => '0'],
    ['ver' => null], ['ver' => 0], ['ver' => 4294967296],
] as $change) {
    $invalid[] = 'Bearer ' . JWT::encode($change + (array) $claims, $secret, 'HS256');
}
foreach ($invalid as $header) {
    try {
        $tokens->verify($header);
        throw new RuntimeException('Accepted an invalid token.');
    } catch (DomainException $error) {
        if ($error->getCode() !== 401) {
            throw $error;
        }
    }
}
echo "PASS: token lifetime, identity, audience, signature, version and expiry checks.\n";
