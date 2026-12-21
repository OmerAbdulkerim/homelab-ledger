<?php
declare(strict_types=1);

namespace HomelabLedger\Service;

final class StaleRecord extends \DomainException
{
    public function __construct()
    {
        parent::__construct('This record has changed. Review the latest version before continuing.', 409);
    }
}
