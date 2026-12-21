<?php
declare(strict_types=1);

use HomelabLedger\Service\UserService;

foreach (['register', 'login'] as $action) {
    $app->route('POST /api/auth/' . $action, function () use ($app, $auth, $action, $log, $input, $limits): void {
        try {
            $limits->check($action);
            $session = $auth()->$action($input($app));
        } catch (Throwable $e) {
            $log->error("$action failed");
            throw $e;
        }
        $log->identify($session['user']);
        $log->info("$action success");
        $app->json($session, $action === 'register' ? 201 : 200);
    });
}

$app->route('GET|PATCH /api/auth/me', function () use ($app, $access, $input, $makeService, $version, $confirm): void {
    $actor = $access->actor;
    if ($app->request()->method !== 'PATCH') {
        $app->json($actor);
        return;
    }
    $expected = $version();
    $data = $input($app);
    if (array_diff(array_keys($data), ['name', 'email', 'password', 'current_password'])
        || ($actor['must_change_password'] && (!isset($data['password']) || isset($data['name']) || isset($data['email'])))) {
        throw new DomainException('Only allowed profile fields may be changed.', 403);
    }
    $users = $makeService(UserService::class);
    if (array_key_exists('email', $data) || array_key_exists('password', $data)) {
        $confirm($users, $data, true);
    }
    $app->json($users->update($actor['id'], $data, $expected));
})->addMiddleware([$access, $access->allow(['GET', 'PATCH'], true)]);

$app->route('POST /api/auth/logout-everywhere', function () use ($app, $auth): void {
    $auth()->logoutEverywhere($_SERVER['HTTP_AUTHORIZATION'] ?? '');
    $app->json(['message' => 'All sessions ended.']);
})->addMiddleware([$access, $access->allow(['POST'], true)]);

$app->route('GET /api/assignees', function () use ($app, $makeService): void {
    $app->json($makeService(UserService::class)->assignees());
})->addMiddleware([$access, $access->allow(['GET'])]);
