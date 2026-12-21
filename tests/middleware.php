<?php
declare(strict_types=1);

use flight\Engine;
use HomelabLedger\Middleware\ErrorHandler;
use HomelabLedger\Middleware\RateLimit;
use HomelabLedger\Middleware\RequestLog;

require dirname(__DIR__) . '/vendor/autoload.php';

$dir = dirname(__DIR__) . '/test-results/middleware-' . bin2hex(random_bytes(8));
$log = new RequestLog($dir);
$now = 119;
$clock = static function () use (&$now): int {
    return $now;
};
$limit = new RateLimit($dir, ['confirm' => 1], $clock);
$_SERVER['REMOTE_ADDR'] = '127.0.0.1';
$limit->check('confirm', 1);
try {
    (new RateLimit($dir, ['confirm' => 1], $clock))->check('confirm', 1);
    throw new RuntimeException('Did not throttle the second confirmation');
} catch (DomainException $error) {
    if ($error->getCode() !== 429) {
        throw $error;
    }
}
$counter = glob($dir . '/*.limit')[0];
$now = 120;
$limit->check('confirm', 1);
$limit->check('confirm', 2);
file_put_contents($counter, 'invalid');
foreach ([$limit, new RateLimit($dir, ['confirm' => 'invalid'], $clock)] as $index => $invalid) {
    try {
        $invalid->check('confirm', $index === 0 ? 1 : 3);
    } catch (RuntimeException) {
        continue;
    }
    throw new RuntimeException('Invalid limit or counter must fail closed.');
}
$_SERVER['REMOTE_ADDR'] = '127.0.0.2';
$limit->check('confirm', 1);

foreach ([new PDOException('sensitive query'), new RuntimeException('private path')] as $exception) {
    $app = new Engine();
    $handler = new ErrorHandler($app, $log);
    ob_start();
    $handler($exception);
    $body = ob_get_clean();
    if ($app->response()->status() !== 500 || json_decode($body, true) !== ['error' => 'An internal error occurred.']) {
        throw new RuntimeException('Unexpected internal error response');
    }
    $events = file_get_contents($dir . '/error.log');
    if (!str_contains($events, $exception::class) || str_contains($events, $exception->getMessage())) {
        throw new RuntimeException('Unexpected error log');
    }
}
echo "PASS: confirmation limits, recovery, independent counters and safe database and exception responses.\n";
