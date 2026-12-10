<?php

namespace App\Jobs;

use App\Mail\QuotationMail;
use App\Models\QuotationEmail;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\Jobs\SyncJob;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Throwable;

/**
 * Sends one recorded quotation email and marks it sent or failed. The payload
 * is encrypted on the queue because it can carry a customer link token.
 * A failed send never breaks the request that queued it.
 */
class SendQuotationEmail implements ShouldBeEncrypted, ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable;

    public int $tries = 3;

    public function __construct(
        public int $emailId,
        public ?string $actionUrl = null,
        public ?string $actionLabel = null,
        public ?string $replyToEmail = null,
        public ?string $replyToName = null,
    ) {}

    public function handle(): void
    {
        $email = QuotationEmail::query()->with('quotation')->find($this->emailId);

        if (! $email instanceof QuotationEmail || $email->status === QuotationEmail::STATUS_SENT) {
            return;
        }

        try {
            Mail::to($email->to_email, $email->to_name)->send(new QuotationMail(
                $email,
                $this->actionUrl,
                $this->actionLabel,
                $this->replyToEmail,
                $this->replyToName,
            ));
        } catch (Throwable $exception) {
            // A real queue retries later; the sync queue (and a direct call) records the failure now.
            if ($this->job !== null && ! $this->job instanceof SyncJob && $this->attempts() < $this->tries) {
                $this->release(60 * $this->attempts());

                return;
            }

            $this->markFailed($email, $exception);

            return;
        }

        $email->forceFill([
            'status' => QuotationEmail::STATUS_SENT,
            'sent_at' => now(),
            'error' => null,
        ])->save();
    }

    public function failed(Throwable $exception): void
    {
        $email = QuotationEmail::query()->find($this->emailId);

        if ($email instanceof QuotationEmail) {
            $this->markFailed($email, $exception);
        }
    }

    private function markFailed(QuotationEmail $email, Throwable $exception): void
    {
        report($exception);

        $email->forceFill([
            'status' => QuotationEmail::STATUS_FAILED,
            // Only the kind of failure is shown in the app; details go to the log.
            'error' => Str::limit(class_basename($exception), 200),
        ])->save();
    }
}
