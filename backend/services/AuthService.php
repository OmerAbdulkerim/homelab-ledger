<?php
declare(strict_types=1);

namespace HomelabLedger\Service;

use DomainException;
use HomelabLedger\Dao\UserDao;
use PDO;

final class AuthService
{
    private UserDao $users;

    public function __construct(private PDO $pdo, private TokenService $tokens)
    {
        $this->users = new UserDao($pdo);
    }

    public function login(array $data): array
    {
        if (!is_string($data['email'] ?? null) || !is_string($data['password'] ?? null)
            || count($data) !== 2 || strlen($data['email']) > 254) {
            throw new DomainException('Enter an email address and password.', 422);
        }
        $account = $this->users->getByEmail($data['email']);
        if (!$account || !self::matches($data['password'], $account)) {
            throw new DomainException('Email or password is incorrect.', 401);
        }
        return $this->session($account);
    }

    public function register(array $data): array
    {
        $user = (new UserService($this->pdo))->create($data);
        // Sign the initial version only. A later reset must invalidate this session.
        return $this->session($user + ['token_version' => 1]);
    }

    private function session(array $account): array
    {
        return $this->tokens->issue($account) + ['user' => UserService::profile($account)];
    }

    public function authenticate(string $header, bool $forUpdate = false): array
    {
        $claims = $this->tokens->verify($header);
        $account = $this->users->getById((int) $claims->sub, $forUpdate);
        if (!$account || $account['token_version'] !== $claims->ver) {
            throw new DomainException('Sign in again to continue.', 401);
        }
        return UserService::profile($account);
    }

    public static function matches(mixed $password, array $account): bool
    {
        return is_string($password) && strlen($password) <= 72 && !str_contains($password, "\0")
            && password_verify($password, $account['password_hash']);
    }

    public function logoutEverywhere(string $header): void
    {
        $claims = $this->tokens->verify($header);
        if (!$this->users->revokeSessions((int) $claims->sub, $claims->ver)) {
            throw new DomainException('Sign in again to continue.', 401);
        }
    }
}
