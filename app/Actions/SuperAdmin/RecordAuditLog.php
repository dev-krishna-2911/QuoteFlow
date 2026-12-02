<?php

namespace App\Actions\SuperAdmin;

use App\Models\AuditLog;
use App\Models\User;
use Illuminate\Http\Request;

/**
 * Append-only audit trail for Super Admin actions. Never updates or deletes.
 */
class RecordAuditLog
{
    /**
     * @param  array<string, mixed>  $metadata
     */
    public function __invoke(
        string $action,
        ?User $actor = null,
        ?string $targetType = null,
        ?int $targetId = null,
        ?int $departmentId = null,
        string $result = AuditLog::RESULT_SUCCESS,
        array $metadata = [],
        ?string $ipAddress = null,
    ): AuditLog {
        return AuditLog::create([
            'actor_id' => $actor?->id,
            'actor_label' => $actor?->name,
            'action' => $action,
            'target_type' => $targetType,
            'target_id' => $targetId,
            'department_id' => $departmentId,
            'result' => $result,
            'metadata' => $this->redact($metadata),
            'ip_address' => $ipAddress,
        ]);
    }

    /**
     * @param  array<mixed>  $metadata
     * @return array<mixed>
     */
    private function redact(array $metadata): array
    {
        $sensitive = ['password', 'password_confirmation', 'token', 'secret', 'api_key', 'access_token', 'remember_token', 'two_factor_secret', 'two_factor_recovery_codes', 'credential'];

        $clean = [];

        foreach ($metadata as $key => $value) {
            $keyName = is_string($key) ? $key : (string) $key;

            if (in_array(mb_strtolower($keyName), $sensitive, true)) {
                $clean[$key] = '[redacted]';

                continue;
            }

            $clean[$key] = is_array($value) ? $this->redact($value) : $value;
        }

        return $clean;
    }

    /**
     * @param  array<string, mixed>  $metadata
     */
    public function fromRequest(Request $request, string $action, ?string $targetType = null, ?int $targetId = null, ?int $departmentId = null, string $result = AuditLog::RESULT_SUCCESS, array $metadata = []): AuditLog
    {
        return $this(
            $action,
            $request->user(),
            $targetType,
            $targetId,
            $departmentId,
            $result,
            $metadata,
            $request->ip(),
        );
    }
}
