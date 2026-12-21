<?php
declare(strict_types=1);

use HomelabLedger\Config\Database;
use HomelabLedger\Middleware\Access;
use HomelabLedger\Middleware\ErrorHandler;
use HomelabLedger\Middleware\RateLimit;
use HomelabLedger\Middleware\RequestLog;
use HomelabLedger\Service\ApplicationService;
use HomelabLedger\Service\AuthService;
use HomelabLedger\Service\CrudService;
use HomelabLedger\Service\DeploymentService;
use HomelabLedger\Service\MaintenanceTaskService;
use HomelabLedger\Service\ServerService;
use HomelabLedger\Service\TokenService;
use HomelabLedger\Service\UserService;
use flight\Engine;
use flight\net\Route;

ini_set('display_errors', '0');
$root = dirname(__DIR__, 2);
require $root . '/vendor/autoload.php';
$testRun = getenv('HOMELAB_API_TEST_RUN', true);
$isolated = $testRun !== false || getenv('HOMELAB_TEST_LOGS', true) === '1';
$log = new RequestLog($isolated ? $root . '/test-results/' . hash('sha256', (string) $testRun) : $root . '/backend/logs');

header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

if (PHP_SAPI !== 'cli-server'
    || realpath($_SERVER['DOCUMENT_ROOT'] ?? '') !== __DIR__
    || ($_SERVER['REMOTE_ADDR'] ?? '') !== '127.0.0.1'
    || !preg_match('/\A127\.0\.0\.1(?::[0-9]+)?\z/', $_SERVER['HTTP_HOST'] ?? '')) {
    http_response_code(404);
    exit;
}

if (PHP_INT_SIZE < 8) {
    http_response_code(503);
    header('Content-Type: application/json');
    echo '{"error":"The API requires 64-bit PHP."}';
    exit;
}

// Bound the raw input before Flight constructs and parses its request.
$maxRequestBytes = 65536;
if ((int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > $maxRequestBytes) {
    http_response_code(413);
    header('Content-Type: application/json');
    echo '{"error":"Request body exceeds 65536 bytes."}';
    exit;
}
$requestBody = file_get_contents('php://input', false, null, 0, $maxRequestBytes + 1);
if ($requestBody === false || strlen($requestBody) > $maxRequestBytes) {
    http_response_code($requestBody === false ? 400 : 413);
    header('Content-Type: application/json');
    echo $requestBody === false
        ? '{"error":"Request body could not be read."}'
        : '{"error":"Request body exceeds 65536 bytes."}';
    exit;
}
unset($requestBody);

$app = new Engine();
$log->register($app);
$app->map('error', new ErrorHandler($app, $log));
$app->set('flight.allow_method_override', false);

$requestedTestRun = $_SERVER['HTTP_X_HOMELAB_TEST_RUN'] ?? null;
$testConnection = null;
if ($testRun !== false || $requestedTestRun !== null) {
    $runPattern = '/\A[a-f0-9]{32}\z/';
    if ($testRun === false || !preg_match($runPattern, $testRun)
        || $requestedTestRun === null || !preg_match($runPattern, $requestedTestRun)
        || !hash_equals($testRun, $requestedTestRun)) {
        $app->json(['error' => 'API test run not authorized.'], 403);
        $app->response()->send();
        exit;
    }

    try {
        $testConnection = Database::connectForApiTests();
    } catch (Throwable) {
        $log->error('test database unavailable');
        $app->json(['error' => 'API test database unavailable.'], 503);
        $app->response()->send();
        exit;
    }
    $app->response()->header('X-Homelab-Test-Run', $testRun);
}

$app->map('notFound', fn() => $app->json(['error' => 'Endpoint not found.'], 404));
$app->map('methodNotFound', function (Route $route) use ($app, $log): void {
    $log->recordRoute($route);
    $app->response()->header('Allow', implode(', ', $route->methods));
    $app->json(['error' => 'Method not allowed.'], 405);
});
$assets = [
    '/' => ['text/html; charset=utf-8', $root . '/index.html'],
    '/frontend/assets/homelab.webp' => ['image/webp', $root . '/frontend/assets/homelab.webp'],
    '/frontend/assets/preview.png' => ['image/png', $root . '/frontend/assets/preview.png'],
    '/docs' => ['text/html; charset=utf-8', $root . '/docs/swagger.html'],
    '/openapi.json' => ['application/json', $root . '/docs/openapi.json'],
    '/swagger-ui.css' => ['text/css', $root . '/node_modules/swagger-ui-dist/swagger-ui.css'],
    '/swagger-ui-bundle.js' => ['text/javascript', $root . '/node_modules/swagger-ui-dist/swagger-ui-bundle.js'],
];
$types = ['js' => 'text/javascript', 'mjs' => 'text/javascript', 'css' => 'text/css',
    'woff2' => 'font/woff2', 'svg' => 'image/svg+xml', 'html' => 'text/html; charset=utf-8'];
// Match the literal request path before giving Flight a route pattern.
$path = explode('?', $_SERVER['REQUEST_URI'] ?? '', 2)[0];
$frontend = preg_match('~\A/frontend/(?:css/[\w-]+\.css|assets/[\w-]+\.svg|assets/fonts/[\w-]+\.woff2|js/(?:(?:models|controllers|views|services)/)?[\w-]+\.js|views/[\w-]+\.html)\z~', $path);
$harness = $testRun !== false && in_array($path, ['/tests/templates.html', '/tests/templates.mjs', '/tests/fixtures.mjs'], true);
if ($frontend || $harness) {
    $assets[$path] = [$types[pathinfo($path, PATHINFO_EXTENSION)], $root . $path];
}
if (isset($assets[$path])) {
    [$type, $file] = $assets[$path];
    if (is_file($file) && realpath($file) === $file) {
        $app->route('GET ' . $path, function () use ($app, $type, $file, $path): void {
            $content = file_get_contents($file);
            if ($path === '/') {
                // Use the validated loopback host and port for absolute crawler URLs.
                $content = str_replace('content="/frontend/assets/preview.png"',
                    'content="http://' . $_SERVER['HTTP_HOST'] . '/frontend/assets/preview.png"', $content);
            }
            $app->response()->header('Content-Type', $type)->write($content);
        });
    }
}

$resources = [
    '/api/servers' => ServerService::class,
    '/api/applications' => ApplicationService::class,
    '/api/deployments' => DeploymentService::class,
    '/api/maintenance-tasks' => MaintenanceTaskService::class,
    '/api/users' => UserService::class,
];
// Flight installs its exception handler only when start() runs.
try {
    $config = is_file($root . '/backend/config/local.php') ? require $root . '/backend/config/local.php' : [];
    if (!is_array($config)) {
        throw new RuntimeException('Invalid local configuration.');
    }
    $limits = new RateLimit($log->directory, $config['limits'] ?? []);
} catch (Throwable $error) {
    (new ErrorHandler($app, $log))($error);
    exit;
}
$pdo = $testConnection;
$connection = static function () use (&$pdo): PDO {
    return $pdo ??= Database::connect();
};
$auth = static function () use ($connection, $config, $testRun): AuthService {
    $key = $testRun === false ? 'jwt_secret' : 'test_jwt_secret';
    if ($testRun !== false && ($config[$key] ?? null) === ($config['jwt_secret'] ?? null)) {
        throw new RuntimeException('Configure separate signing keys.');
    }
    return new AuthService($connection(), new TokenService($config[$key] ?? ''));
};
$access = new Access($app, $auth, $log);
$lockActor = static fn(): array => $auth()->authenticate($_SERVER['HTTP_AUTHORIZATION'] ?? '', forUpdate: true);
$makeService = static fn(string $class): CrudService => (new $class($connection()))->forActor($access->actor, $lockActor);
require dirname(__DIR__) . '/routes/crud.php';
require dirname(__DIR__) . '/routes/releases.php';
require dirname(__DIR__) . '/routes/auth.php';
$app->start();
