<?php
declare(strict_types=1);

namespace HomelabLedger\Dao;

require_once __DIR__ . '/BaseDao.php';

final class MaintenanceTaskDao extends BaseDao
{
    protected const TABLE = 'maintenance_tasks';
    protected const COLUMNS = [
        'server_id', 'deployment_id', 'assigned_user_id', 'title',
        'description', 'status', 'due_on', 'completed_at', 'outcome',
    ];

    public function unassignUser(int $id): void
    {
        // ON DELETE SET NULL alone would leave stale task forms on the same version.
        $statement = $this->pdo->prepare(
            'UPDATE maintenance_tasks SET assigned_user_id = NULL, row_version = row_version + 1 WHERE assigned_user_id = :id'
        );
        $statement->execute(['id' => $id]);
    }
}
