<?php
declare(strict_types=1);

namespace HomelabLedger\Middleware;

use Closure;
use DomainException;
use RuntimeException;

final class RateLimit
{
    public function __construct(private string $directory, private array $limits, private ?Closure $clock = null)
    {
    }

    public function check(string $action, int $actor = 0): void
    {
        $limit = $this->limits[$action] ?? ['login' => 20, 'register' => 10, 'confirm' => 30][$action];
        if (!is_int($limit) || $limit < 1) {
            throw new RuntimeException('Invalid rate limit.');
        }
        $key = hash('sha256', $action . '|' . $actor . '|' . ($_SERVER['REMOTE_ADDR'] ?? ''));
        if (!is_dir($this->directory) && !@mkdir($this->directory, 0700, true) && !is_dir($this->directory)) {
            throw new RuntimeException();
        }
        $handle = fopen($this->directory . '/' . $key . '.limit', 'c+');
        if (!$handle) {
            throw new RuntimeException('Cannot open the rate counter.');
        }
        try {
            if (!flock($handle, LOCK_EX)) {
                throw new RuntimeException('Cannot lock the rate counter.');
            }
            $now = $this->clock ? ($this->clock)() : time();
            $minute = intdiv($now, 60);
            $raw = stream_get_contents($handle);
            $state = $raw === '' ? [$minute, 0] : json_decode($raw, true);
            if (!is_array($state) || count($state) !== 2 || !is_int($state[0] ?? null)
                || !is_int($state[1] ?? null) || $state[1] < 0) {
                throw new RuntimeException('Invalid rate counter.');
            }
            $count = $state[0] === $minute ? $state[1] : 0;
            if ($count >= $limit) {
                header('Retry-After: ' . (60 - $now % 60));
                throw new DomainException('Too many attempts. Try again in a minute.', 429);
            }
            $next = json_encode([$minute, $count + 1], JSON_THROW_ON_ERROR);
            if (!rewind($handle) || fwrite($handle, $next) !== strlen($next)
                || !ftruncate($handle, strlen($next)) || !fflush($handle)) {
                throw new RuntimeException('Cannot persist the rate counter.');
            }
        } finally {
            fclose($handle);
        }
    }
}
