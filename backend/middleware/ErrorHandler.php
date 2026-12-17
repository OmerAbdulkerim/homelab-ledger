<?php
declare(strict_types=1);

namespace HomelabLedger\Middleware;

use DomainException;
use flight\Engine;
use PDOException;
use Throwable;

final class ErrorHandler
{
    public function __construct(private Engine $app, private RequestLog $log)
    {
    }

    public function __invoke(Throwable $error): void
    {
        [$status, $message] = match (true) {
            $error instanceof DomainException => [$error->getCode(), $error->getMessage()],
            $error instanceof \InvalidArgumentException => [422, 'Check the submitted values.'],
            $error instanceof PDOException => match ($error->errorInfo[1] ?? null) {
                1062 => [409, 'A record with the same unique fields already exists.'],
                1217, 1451 => [409, 'Remove the related records before deleting this record.'],
                1216, 1452 => [422, 'A referenced record does not exist.'],
                1205, 1213 => [409, 'A concurrent change interrupted this request. Try again.'],
                default => [500, 'An internal error occurred.'],
            },
            default => [500, 'An internal error occurred.'],
        };
        if ($error instanceof PDOException || $status >= 500) {
            $this->log->error('failure ' . $error::class . ' status=' . $status);
        }
        $body = ['error' => $message];
        if ($error instanceof \HomelabLedger\Service\StaleRecord) {
            $body['code'] = 'stale_record';
        }
        $this->app->json($body, $status);
        $this->app->response()->send();
    }
}
