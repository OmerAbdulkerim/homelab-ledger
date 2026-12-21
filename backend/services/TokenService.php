<?php
declare(strict_types=1);

namespace HomelabLedger\Service;

use Firebase\JWT\JWT;
use Firebase\JWT\Key;
use DomainException;
use RuntimeException;
use UnexpectedValueException;

final class TokenService
{
    private const ISSUER = 'homelab-ledger';
    private const AUDIENCE = 'ledger-api';

    public function __construct(private string $secret)
    {
        if (strlen($secret) < 32 || str_starts_with($secret, 'replace-') || count(count_chars($secret, 1)) < 8) {
            throw new RuntimeException('Configure a random JWT signing key.');
        }
    }

    public function issue(array $account): array
    {
        $now = time();
        $claims = [
            'iss' => self::ISSUER, 'aud' => self::AUDIENCE,
            'sub' => (string) $account['id'], 'ver' => $account['token_version'],
            'iat' => $now, 'exp' => $now + 3600,
        ];
        return ['token' => JWT::encode($claims, $this->secret, 'HS256'), 'expires_at' => $claims['exp']];
    }

    public function verify(string $header): object
    {
        $denied = new DomainException('Sign in again to continue.', 401);
        if (!preg_match('/\ABearer ([A-Za-z0-9._-]+)\z/i', $header, $match)) {
            throw $denied;
        }
        try {
            $claims = JWT::decode($match[1], new Key($this->secret, 'HS256'));
        } catch (UnexpectedValueException | \InvalidArgumentException | \DomainException | \TypeError) {
            throw $denied;
        }
        if (($claims->iss ?? '') !== self::ISSUER || ($claims->aud ?? '') !== self::AUDIENCE
            || !is_string($claims->sub ?? null) || !ctype_digit($claims->sub)
            || (int) $claims->sub < 1 || (int) $claims->sub > 4294967295
            || !is_int($claims->ver ?? null) || $claims->ver < 1 || $claims->ver > 4294967295
            || !is_int($claims->iat ?? null)
            || !is_int($claims->exp ?? null) || $claims->iat > time() || $claims->exp <= time()
            || $claims->exp - $claims->iat !== 3600) {
            throw $denied;
        }
        return $claims;
    }
}
