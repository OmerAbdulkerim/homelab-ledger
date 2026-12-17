<?php
declare(strict_types=1);

namespace HomelabLedger\Dao;

use PDO;
use RuntimeException;

require_once __DIR__ . '/BaseDao.php';

final class UserDao extends BaseDao
{
    protected const TABLE = 'users';
    protected const COLUMNS = ['name', 'email', 'password_hash', 'role', 'token_version', 'must_change_password'];

    // Internal credential lookup. Services remove password_hash from API responses.
    public function getByEmail(string $email): ?array
    {
        $statement = $this->pdo->prepare('SELECT * FROM users WHERE email = :email');
        $statement->execute(['email' => $email]);
        return $statement->fetch() ?: null;
    }

    public function assignees(): array
    {
        $statement = $this->pdo->prepare('SELECT id, name FROM users ORDER BY id');
        $statement->execute();
        return $statement->fetchAll();
    }

    public function revokeSessions(int $id, int $version): bool
    {
        $statement = $this->pdo->prepare(
            'UPDATE users SET token_version = token_version + 1, row_version = row_version + 1
             WHERE id = :id AND token_version = :version'
        );
        $statement->execute(['id' => $id, 'version' => $version]);
        return $statement->rowCount() === 1;
    }

    public function adminIdsForUpdate(): array
    {
        if (!$this->pdo->inTransaction()) {
            throw new RuntimeException('Admin locks require a transaction.');
        }
        $statement = $this->pdo->prepare('SELECT id FROM users WHERE role = :role ORDER BY id FOR UPDATE');
        $statement->execute(['role' => 'admin']);
        return $statement->fetchAll(PDO::FETCH_COLUMN);
    }
}
