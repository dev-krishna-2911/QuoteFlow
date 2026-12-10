<?php

namespace App\Notifications;

use App\Models\User;
use Illuminate\Bus\Queueable;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/**
 * Admin activity notification emailed to other active Super Admins.
 * Never contains secrets.
 */
class AdminActivityNotification extends Notification
{
    use Queueable;

    public function __construct(
        public readonly string $event,
        public readonly string $summary,
        public readonly string $actorLabel,
    ) {}

    /**
     * @return array<int, string>
     */
    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        $platform = (string) config('app.name', 'QuoteFlow');
        $name = $notifiable instanceof User ? $notifiable->name : '';

        return (new MailMessage)
            ->subject("[{$platform}] Admin activity: {$this->event}")
            ->greeting("Hello {$name},")
            ->line("{$this->actorLabel} performed an administrative action.")
            ->line($this->summary)
            ->action('Review audit logs', url('/super-admin/audit-logs'))
            ->line('You receive this because admin activity notifications are enabled for your account.');
    }
}
