<?php

namespace App\Actions\SalesExecutive;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * Background PDF downloads. "Download PDF" starts an export: the PDF is made
 * by the queue worker (RenderQuotationPdf), so the web server stays free for
 * the user's other clicks while it renders. The page polls the status and
 * fetches the file once it is ready; the file is deleted when downloaded.
 *
 * State lives in the cache for one hour and belongs to one user and one
 * quotation; nobody else can read or download it.
 *
 * @phpstan-type Export array{quotation_id:int, user_id:int, department_id:int, status:string, started_at:int}
 */
final class QuotationPdfExports
{
    public const QUEUED = 'queued';

    public const RENDERING = 'rendering';

    public const READY = 'ready';

    public const FAILED = 'failed';

    private const TTL_SECONDS = 3600;

    private const DIRECTORY = 'pdf-exports';

    private const DISK = 'local';

    public function start(int $quotationId, int $userId, int $departmentId): string
    {
        $this->pruneOldFiles();

        $id = (string) Str::uuid();
        $this->put($id, [
            'quotation_id' => $quotationId,
            'user_id' => $userId,
            'department_id' => $departmentId,
            'status' => self::QUEUED,
            'started_at' => now()->getTimestamp(),
        ]);

        return $id;
    }

    /** @return Export|null */
    public function find(string $id): ?array
    {
        if (! Str::isUuid($id)) {
            return null;
        }

        $export = Cache::get($this->key($id));

        if (! is_array($export)) {
            return null;
        }

        return [
            'quotation_id' => (int) ($export['quotation_id'] ?? 0),
            'user_id' => (int) ($export['user_id'] ?? 0),
            'department_id' => (int) ($export['department_id'] ?? 0),
            'status' => (string) ($export['status'] ?? self::FAILED),
            'started_at' => (int) ($export['started_at'] ?? 0),
        ];
    }

    /**
     * The export, only when it belongs to this user and quotation.
     *
     * @return Export|null
     */
    public function findFor(string $id, int $quotationId, int $userId): ?array
    {
        $export = $this->find($id);

        return $export !== null && $export['quotation_id'] === $quotationId && $export['user_id'] === $userId
            ? $export
            : null;
    }

    /**
     * Claim the export for rendering. Exactly one renderer wins, so a queue
     * worker and a spawned process never both render the same PDF.
     */
    public function claim(string $id): bool
    {
        $export = $this->find($id);

        if ($export === null || $export['status'] !== self::QUEUED) {
            return false;
        }

        if (! Cache::add($this->key($id).':claim', true, self::TTL_SECONDS)) {
            return false;
        }

        $this->setStatus($id, self::RENDERING);

        return true;
    }

    /**
     * PHP's built-in server (`php artisan serve`) answers one request at a
     * time, so a PDF must not be rendered inside it, and a development
     * machine often runs no queue worker. There the export is rendered by a
     * separate PHP process started here; the web server stays free for the
     * user's next click. Real servers (php-fpm and the like) answer many
     * requests at once and rely on the queue worker instead.
     */
    public function spawnRenderer(string $id): void
    {
        if (PHP_SAPI !== 'cli-server' || ! Str::isUuid($id) || ! function_exists('popen')) {
            return;
        }

        $command = escapeshellarg(PHP_BINARY).' '.escapeshellarg(base_path('artisan')).' quotations:render-pdf-export '.escapeshellarg($id);

        if (PHP_OS_FAMILY === 'Windows') {
            $handle = popen('start "" /B '.$command.' > NUL 2>&1', 'r');
        } else {
            $handle = popen($command.' > /dev/null 2>&1 &', 'r');
        }

        if (is_resource($handle)) {
            pclose($handle);
        }
    }

    public function store(string $id, string $pdf): void
    {
        Storage::disk(self::DISK)->put($this->path($id), $pdf);
        $this->setStatus($id, self::READY);
    }

    public function markFailed(string $id): void
    {
        $this->setStatus($id, self::FAILED);
    }

    public function absolutePath(string $id): ?string
    {
        $disk = Storage::disk(self::DISK);

        return $disk->exists($this->path($id)) ? $disk->path($this->path($id)) : null;
    }

    /** Forget the export and its file (after the download, or when abandoned). */
    public function forget(string $id): void
    {
        Cache::forget($this->key($id));
        Cache::forget($this->key($id).':claim');
        Storage::disk(self::DISK)->delete($this->path($id));
    }

    /** Forget the state only; the downloaded file deletes itself after sending. */
    public function forgetState(string $id): void
    {
        Cache::forget($this->key($id));
        Cache::forget($this->key($id).':claim');
    }

    private function setStatus(string $id, string $status): void
    {
        $export = $this->find($id);

        if ($export !== null) {
            $export['status'] = $status;
            $this->put($id, $export);
        }
    }

    /** @param  Export  $export */
    private function put(string $id, array $export): void
    {
        Cache::put($this->key($id), $export, self::TTL_SECONDS);
    }

    /** Files nobody fetched (tab closed mid-way) are removed after an hour. */
    private function pruneOldFiles(): void
    {
        $disk = Storage::disk(self::DISK);
        $cutoff = now()->getTimestamp() - self::TTL_SECONDS;

        foreach ($disk->files(self::DIRECTORY) as $file) {
            if ($disk->lastModified($file) < $cutoff) {
                $disk->delete($file);
            }
        }
    }

    private function key(string $id): string
    {
        return 'quotation-pdf-export:'.$id;
    }

    private function path(string $id): string
    {
        return self::DIRECTORY.'/'.$id.'.pdf';
    }
}
