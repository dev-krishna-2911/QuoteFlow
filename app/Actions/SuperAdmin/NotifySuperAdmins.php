<?php

namespace App\Actions\SuperAdmin;

use App\Models\PlatformSetting;
use App\Models\Role;
use App\Models\User;
use App\Notifications\AdminActivityNotification;
use App\Notifications\SecurityAlertNotification;
use Illuminate\Support\Facades\Notification;
use Throwable;

/**
 * Sends real, opt-in notifications. Never sends secrets.
 */
class NotifySuperAdmins
{
    /**
     * Email the acting user a security alert, if security alerts are enabled.
     */
    public function securityAlert(User $recipient, string $event, string $summary): void
    {
        if (! self::enabled('notifications.security_alerts', true)) {
            return;
        }

        try {
            $recipient->notify(new SecurityAlertNotification($event, $summary));
        } catch (Throwable) {
            // Notifications must never break the underlying action.
        }
    }

    /**
     * Email OTHER active Super Admins about admin activity, if enabled.
     */
    public function adminActivity(User $actor, string $event, string $summary): void
    {
        if (! self::enabled('notifications.admin_activity', false)) {
            return;
        }

        try {
            $superAdminRoleIds = Role::query()->where('slug', Role::SUPER_ADMIN)->pluck('id');

            $recipients = User::query()
                ->where('id', '!=', $actor->id)
                ->where('status', User::STATUS_ACTIVE)
                ->whereIn('role_id', $superAdminRoleIds)
                ->whereNotNull('email')
                ->get();

            if ($recipients->isEmpty()) {
                return;
            }

            Notification::send($recipients, new AdminActivityNotification($event, $summary, $actor->name));
        } catch (Throwable) {
            // Notifications must never break the underlying action.
        }
    }

    public static function enabled(string $key, bool $default): bool
    {
        try {
            $value = PlatformSetting::get($key);

            if ($value === null) {
                return $default;
            }

            return $value === '1' || $value === 'true';
        } catch (Throwable) {
            return $default;
        }
    }
}
