<?php
declare(strict_types=1);

namespace HomelabLedger\Service;

use HomelabLedger\Dao\UserDao;
use DomainException;
use HomelabLedger\Dao\MaintenanceTaskDao;
use InvalidArgumentException;
use PDO;

final class UserService extends CrudService
{
    private UserDao $users;

    public function __construct(PDO $pdo)
    {
        $this->users = new UserDao($pdo);
        parent::__construct($pdo, $this->users);
    }

    protected function validate(array $data, bool $creating): array
    {
        $this->validateFields($data, $creating, ['name', 'email', 'password'], $creating ? [] : ['role']);
        $this->validateText($data, ['name' => 80, 'email' => 254], nonblank: true);
        if (isset($data['email']) && filter_var($data['email'], FILTER_VALIDATE_EMAIL) === false) {
            throw new InvalidArgumentException('Enter a valid email address.');
        }
        $this->validateChoice($data, 'role', ['admin', 'user']);
        if (array_key_exists('password', $data)) {
            $password = $data['password'];
            if (!is_string($password) || !mb_check_encoding($password, 'UTF-8')
                || mb_strlen($password, 'UTF-8') < 8 || strlen($password) > 72 || str_contains($password, "\0")) {
                throw new InvalidArgumentException('Password must have at least 8 characters and at most 72 UTF-8 bytes without NUL.');
            }
            $data['password_hash'] = password_hash($password, PASSWORD_DEFAULT);
            unset($data['password']);
        }
        return $data;
    }

    public static function profile(array $row): array
    {
        return array_intersect_key($row, array_flip(['id', 'name', 'email', 'role', 'row_version', 'must_change_password']));
    }

    protected function present(?array $row): ?array
    {
        return $row === null ? null : self::profile($row);
    }

    public function assignees(): array
    {
        return $this->users->assignees();
    }

    public function confirm(mixed $password, ?string $newPassword = null): void
    {
        $actor = $this->users->getById($this->actor['id']);
        if (!$actor || !AuthService::matches($password, $actor)) {
            throw new DomainException('Current password is incorrect.', 422);
        }
        if ($newPassword !== null && $newPassword === $password) {
            throw new DomainException('Choose a different password.', 422);
        }
    }

    protected function prepare(array $data, array $current): array
    {
        if (!$current) {
            // Public registration has no actor. Admin-created accounts start restricted.
            $data['must_change_password'] = (int) ($this->actor !== null);
            return $data;
        }
        if (isset($data['password_hash'])) {
            $data['must_change_password'] = (int) ($this->actor['id'] !== $current['id']);
        }
        if (isset($data['password_hash']) || ($data['email'] ?? $current['email']) !== $current['email']
            || ($data['role'] ?? $current['role']) !== $current['role']) {
            $data['token_version'] = $current['token_version'] + 1;
        }
        return $data;
    }

    protected function beforeUpdate(int $id, array $data): void
    {
        if (isset($data['role']) && $this->actor['id'] === $id) {
            throw new DomainException('You cannot change your own role.', 409);
        }
        if (($data['role'] ?? null) === 'user') {
            $this->keepAnAdmin($id);
        }
    }

    protected function beforeDelete(int $id): void
    {
        if ($id === $this->actor['id']) {
            throw new DomainException('You cannot delete your active account.', 409);
        }
        $this->keepAnAdmin($id);
        (new MaintenanceTaskDao($this->pdo))->unassignUser($id);
    }

    private function keepAnAdmin(int $id): void
    {
        $admins = $this->users->adminIdsForUpdate();
        if (count($admins) === 1 && (int) $admins[0] === $id) {
            throw new DomainException('Keep at least one admin in the workspace.', 409);
        }
    }
}
