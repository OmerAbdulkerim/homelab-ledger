<?php
declare(strict_types=1);

namespace HomelabLedger\Middleware;

use Closure;
use DomainException;
use flight\Engine;

final class Access
{
    public array $actor;

    public function __construct(private Engine $app, private Closure $auth, private RequestLog $log)
    {
    }

    public function before(): void
    {
        $this->actor = ($this->auth)()->authenticate($_SERVER['HTTP_AUTHORIZATION'] ?? '');
        $this->log->identify($this->actor);
    }

    public function allow(array $regularMethods = [], bool $duringReset = false): Closure
    {
        return function () use ($regularMethods, $duringReset): void {
            if (!$duringReset && $this->actor['must_change_password']) {
                throw new DomainException('Change your temporary password before continuing.', 403);
            }
            $method = $this->app->request()->method;
            if ($this->actor['role'] !== 'admin' && !in_array($method === 'HEAD' ? 'GET' : $method, $regularMethods, true)) {
                throw new DomainException('This action requires an administrator.', 403);
            }
        };
    }
}
