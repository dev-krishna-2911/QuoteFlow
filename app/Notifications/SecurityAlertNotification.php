<?php

namespace App\Notifications;

use App\Models\User;
use Illuminate\Bus\Queueable;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/**
 * Security alert emailed to a Super Admin. Never contains secrets.
 */
class SecurityAlertNotification extends Notification
{
    use Queueable;

    public function __construct(
        public readonly string $event,
        public readonly string $summary,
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
            ->subject("[{$platform}] Security alert: {$this->event}")
            ->greeting("Hello {$name},")
            ->line($this->summary)
            ->line('If you did not perform this action, review your account security immediately.')
            ->action('Review platform settings', url('/super-admin/settings'))
            ->line('This is an automated security notification. No passwords or secrets are included.');
    }
}
