<?php
declare(strict_types=1);

use flight\Engine;
use HomelabLedger\Service\CrudService;

if (!isset($app, $resources)) {
    http_response_code(404);
    return;
}

$recordId = static function (string $value): int {
    $id = filter_var($value, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 4294967295]]);
    return $id === false || !ctype_digit($value) ? throw new DomainException('Use a valid record ID.', 400) : $id;
};

$input = static function (Engine $app): array {
    $request = $app->request();
    if (strtolower(trim(explode(';', $request->type, 2)[0])) !== 'application/json') {
        throw new DomainException('Use application/json.', 415);
    }
    try {
        $body = json_decode($request->getBody(), false, 32, JSON_THROW_ON_ERROR);
    } catch (JsonException) {
        throw new DomainException('Send a valid JSON object.', 400);
    }
    if (!$body instanceof stdClass) {
        throw new DomainException('Send a valid JSON object.', 400);
    }
    return (array) $body;
};

$version = static function () use ($recordId): int {
    $raw = $_SERVER['HTTP_X_RECORD_VERSION'] ?? '';
    if (!ctype_digit($raw) || (int) $raw < 1 || (int) $raw > 4294967295) {
        throw new DomainException('Supply the record version in X-Record-Version.', 400);
    }
    return (int) $raw;
};

$confirm = static function ($users, array &$data, bool $own = false) use ($access, $limits, $log): void {
    $limits->check('confirm', $access->actor['id']);
    try {
        $users->confirm($data['current_password'] ?? null, $own && is_string($data['password'] ?? null) ? $data['password'] : null);
    } catch (DomainException $error) {
        $log->error('confirmation rejected');
        throw $error;
    }
    unset($data['current_password']);
};

foreach ($resources as $path => $serviceClass) {
    $service = static fn(): CrudService => $makeService($serviceClass);
    $regular = match ($path) {
        '/api/users' => [],
        '/api/maintenance-tasks' => ['GET', 'POST', 'PATCH'],
        default => ['GET'],
    };
    $rules = [$access, $access->allow($regular)];
    $app->route('GET|POST ' . $path, function () use ($app, $input, $path, $service, $confirm): void {
        $records = $service();
        if ($app->request()->method !== 'POST') {
            $app->json($records->getAll());
            return;
        }
        $data = $input($app);
        if ($path === '/api/users') {
            $confirm($records, $data);
        }
        $record = $records->create($data);
        $app->response()->header('Location', $path . '/' . $record['id']);
        $app->json($record, 201);
    })->addMiddleware($rules);

    $app->route('GET|PATCH|DELETE ' . $path . '/@id', function (string $value) use (
        $app, $recordId, $input, $service, $version, $confirm, $path, $access
    ): void {
        $id = $recordId($value);
        $method = $app->request()->method;
        $records = $service();
        if ($method === 'DELETE') {
            $expected = $version();
            if ($path === '/api/users') {
                $data = $input($app);
                $confirm($records, $data);
            }
            if (!$records->delete($id, $expected)) {
                throw new DomainException('Record not found.', 404);
            }
            $app->json(['message' => 'Record deleted successfully.'], 200);
            return;
        }
        if ($method === 'PATCH') {
            $expected = $version();
            $data = $input($app);
            if ($path === '/api/users') {
                if ($id === $access->actor['id']) {
                    throw new DomainException('Use Account to update your own profile.', 409);
                }
                if (array_intersect(array_keys($data), ['role', 'email', 'password'])) {
                    $confirm($records, $data);
                }
            }
            $record = $records->update($id, $data, $expected);
        } else {
            $record = $records->getById($id);
        }
        if ($record === null) {
            throw new DomainException('Record not found.', 404);
        }
        $app->json($record);
    })->addMiddleware($rules);
}
