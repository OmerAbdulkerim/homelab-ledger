<?php
declare(strict_types=1);

namespace HomelabLedger\Middleware;

use flight\Engine;
use flight\net\Route;

final class RequestLog
{
    private int $start;
    private string $id;
    private string $actor = 'user=- role=-';
    private string $route = 'unmatched';

    public function __construct(public readonly string $directory)
    {
        $this->start = hrtime(true);
        $this->id = bin2hex(random_bytes(8));
        header('X-Request-ID: ' . $this->id);
        // Also covers pre-Flight size limits, test isolation and exceptions.
        register_shutdown_function(function (): void {
            $status = http_response_code() ?: 200;
            $method = preg_replace('/[^A-Z]/', '', $_SERVER['REQUEST_METHOD'] ?? '');
            $elapsed = round((hrtime(true) - $this->start) / 1e6, 1);
            $this->info("$method $this->route $status {$elapsed}ms");
            if (in_array($status, [401, 403, 429], true)) {
                $this->error("rejected $method $this->route $status");
            }
        });
    }

    public function register(Engine $app): void
    {
        $app->onEvent('flight.route.matched', $this->recordRoute(...));
    }

    public function recordRoute(Route $route): void
    {
        $this->route = $route->pattern;
    }

    public function identify(array $user): void
    {
        $this->actor = 'user=' . $user['id'] . ' role=' . $user['role'];
    }

    public function info(string $event): void
    {
        $this->write('info', $event);
    }

    public function error(string $event): void
    {
        $this->write('error', $event);
    }

    private function write(string $level, string $event): void
    {
        $line = sprintf("[%s UTC] %s %s %s request=%s\n", gmdate('Y-m-d H:i:s'), strtoupper($level),
            str_replace(["\r", "\n"], ' ', $event), $this->actor, $this->id);
        try {
            if (!is_dir($this->directory)) {
                @mkdir($this->directory, 0700, true);
            }
            if (@file_put_contents("$this->directory/$level.log", $line, FILE_APPEND | LOCK_EX) !== false) {
                return;
            }
        } catch (\Throwable) {
            // Never expose paths or recursively invoke the API error handler.
        }
        error_log('Ledger log unavailable');
    }
}
