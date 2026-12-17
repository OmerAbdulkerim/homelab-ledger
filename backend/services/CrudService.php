<?php
declare(strict_types=1);

namespace HomelabLedger\Service;

use HomelabLedger\Dao\BaseDao;
use DomainException;
use PDO;
use Throwable;

abstract class CrudService
{
    protected function __construct(protected PDO $pdo, protected BaseDao $dao)
    {
    }

    protected ?array $actor = null;
    private ?\Closure $lockActor = null;

    public function forActor(array $actor, \Closure $lockActor): static
    {
        $this->actor = $actor;
        $this->lockActor = $lockActor;
        return $this;
    }

    public function getAll(): array
    {
        return array_map($this->present(...), $this->dao->getAll());
    }

    public function getById(int $id): ?array
    {
        return $this->present($this->dao->getById($id));
    }

    public function create(array $data): array
    {
        $data = $this->validate($data, creating: true);
        $data = $this->prepare($data, []);
        return $this->transaction(fn(): array => $this->present($this->dao->create($data)));
    }

    public function update(int $id, array $data, int $version): ?array
    {
        $data = $this->validate($data, creating: false);

        return $this->transaction(function () use ($id, $data, $version): ?array {
            $this->beforeUpdate($id, $data);
            $current = $this->dao->getById($id, forUpdate: true);
            if ($current === null) {
                return null;
            }
            $this->authorizeUpdate($current, $data);
            if ($current['row_version'] !== $version) {
                throw new StaleRecord();
            }
            return $this->present($this->dao->update($id, $this->prepare($data, $current)));
        });
    }

    protected function authorizeUpdate(array $current, array $data): void
    {
    }

    public function delete(int $id, int $version): bool
    {
        return $this->transaction(function () use ($id, $version): bool {
            $current = $this->dao->getById($id, forUpdate: true);
            if ($current === null) {
                return false;
            }
            if ($current['row_version'] !== $version) {
                throw new StaleRecord();
            }
            $this->beforeDelete($id);
            return $this->dao->delete($id);
        });
    }

    protected function beforeDelete(int $id): void
    {
    }

    abstract protected function validate(array $data, bool $creating): array;

    protected function beforeUpdate(int $id, array $data): void
    {
    }

    protected function prepare(array $data, array $current): array
    {
        return $data;
    }

    protected function present(?array $row): ?array
    {
        return $row;
    }

    protected function transaction(callable $work): mixed
    {
        $owner = !$this->pdo->inTransaction();
        if ($owner) {
            $this->pdo->beginTransaction();
        }
        try {
            // A session may have been revoked since the route middleware ran.
            // Public registration has no authenticated actor.
            if ($this->lockActor !== null) {
                $this->actor = ($this->lockActor)();
            }
            $result = $work();
            if ($owner) {
                $this->pdo->commit();
            }
            return $result;
        } catch (Throwable $error) {
            if ($owner && $this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $error;
        }
    }

    protected function validateFields(array $data, bool $creating, array $required, array $optional): void
    {
        if ($data === [] || array_diff(array_keys($data), [...$required, ...$optional]) !== []) {
            throw new DomainException('Provide at least one writable field and omit read-only or unknown fields.', 422);
        }
        if ($creating && ($missing = array_diff($required, array_keys($data))) !== []) {
            throw new DomainException('Required fields: ' . implode(', ', $missing) . '.', 422);
        }
    }

    protected function validateText(array $data, array $limits, bool $nonblank = false, bool $nullable = false): void
    {
        foreach (array_intersect_key($data, $limits) as $field => $value) {
            if ($nullable && $value === null) {
                continue;
            }
            if (!is_string($value) || !mb_check_encoding($value, 'UTF-8')
                || mb_strlen($value, 'UTF-8') > $limits[$field]) {
                throw new DomainException("{$field} must be text of at most {$limits[$field]} characters.", 422);
            }
            if ($nonblank && !$this->hasText($value)) {
                throw new DomainException("{$field} must contain non-whitespace text.", 422);
            }
        }
    }

    protected function hasText(string $value): bool
    {
        return preg_match('/[^\p{Z}\x{0009}-\x{000D}\x{0085}\x{FEFF}]/u', $value) === 1;
    }

    protected function validateIntegers(array $data, array $limits, bool $nullable = false): void
    {
        foreach (array_intersect_key($data, $limits) as $field => $value) {
            if ($nullable && $value === null) {
                continue;
            }
            $max = $limits[$field];
            if (!is_int($value) || $value < 1 || $value > $max) {
                throw new DomainException("{$field} must be a whole number between 1 and {$max}.", 422);
            }
        }
    }

    protected function validateDate(array $data, string $field): void
    {
        $value = $data[$field] ?? null;
        if ($value === null) {
            return;
        }
        if (!is_string($value) || !preg_match('/\A([1-9]\d{3})-(\d{2})-(\d{2})\z/', $value, $parts)
            || !checkdate((int) $parts[2], (int) $parts[3], (int) $parts[1])) {
            throw new DomainException("{$field} must be a valid YYYY-MM-DD date or null.", 422);
        }
    }

    protected function validateChoice(array $data, string $field, array $choices): void
    {
        if (array_key_exists($field, $data) && !in_array($data[$field], $choices, true)) {
            throw new DomainException("{$field} must be one of: " . implode(', ', $choices) . '.', 422);
        }
    }
}
