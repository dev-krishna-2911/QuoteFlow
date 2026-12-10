<?php

namespace App\Support;

use Illuminate\Support\HtmlString;
use Illuminate\Validation\ValidationException;

/**
 * Edit manually (E4) under decision D-K: what the salesman typed on the page
 * is stored as plain text runs, each with only bold, italic and underline
 * marks. No HTML from the browser is ever kept; every renderer escapes the
 * text (React does it by itself, the PDF through text()).
 *
 * Stored shape (quotations.manual_edits):
 *  - text: { key: [ {t, b?, i?, u?}, ... ] }  a typed replacement per spot
 *  - hide: [ "r3", ... ]                      item rows taken off the page
 *  - add:  { "r3": 2 }                        empty rows typed in after a row
 *
 * Keys name a spot on the page by position (row "r{n}" is the n-th printed
 * line), so they mean the same in the React document and the PDF. The form
 * is locked while hand edits exist, so the positions cannot move.
 */
final class HandEdits
{
    public const MAX_KEYS = 600;

    public const MAX_RUNS = 60;

    public const MAX_KEY_TEXT = 4000;

    public const MAX_TOTAL_TEXT = 60000;

    public const MAX_ADDED = 20;

    private const KEY = '/^[a-z][a-z0-9]*(\.[a-z0-9]+){0,3}$/';

    private const ROW = '/^r\d{1,3}$/';

    /**
     * @param  array<string, list<array{t: string, b?: true, i?: true, u?: true}>>  $text
     * @param  list<string>  $hide
     * @param  array<string, int>  $add
     */
    private function __construct(
        private readonly array $text,
        private readonly array $hide,
        private readonly array $add,
    ) {}

    /** From the stored column; anything malformed is read as "no edits". */
    public static function from(mixed $stored): self
    {
        if (! is_array($stored)) {
            return new self([], [], []);
        }

        try {
            $clean = self::normalize($stored, 1000);
        } catch (ValidationException) {
            return new self([], [], []);
        }

        return new self($clean['text'] ?? [], $clean['hide'] ?? [], $clean['add'] ?? []);
    }

    /**
     * Checks and cleans what the browser sent. Returns null when nothing is
     * left. Only known shapes survive: unknown fields, marks and keys are
     * dropped, control characters are removed, and the size is capped.
     *
     * @return array{text: array<string, list<array{t: string, b?: true, i?: true, u?: true}>>, hide: list<string>, add: array<string, int>}|null
     */
    public static function normalize(mixed $input, int $rowCount): ?array
    {
        if (! is_array($input)) {
            throw ValidationException::withMessages(['manual' => 'The typed page could not be read.']);
        }

        $text = [];
        $total = 0;
        $rawText = $input['text'] ?? [];

        if (! is_array($rawText) || count($rawText) > self::MAX_KEYS) {
            throw ValidationException::withMessages(['manual' => 'The typed page has too many changes.']);
        }

        foreach ($rawText as $key => $runs) {
            if (! is_string($key) || preg_match(self::KEY, $key) !== 1 || ! is_array($runs) || count($runs) > self::MAX_RUNS) {
                throw ValidationException::withMessages(['manual' => 'The typed page could not be read.']);
            }

            $clean = [];
            $length = 0;

            foreach ($runs as $run) {
                if (! is_array($run) || ! is_string($run['t'] ?? null)) {
                    throw ValidationException::withMessages(['manual' => 'The typed page could not be read.']);
                }

                // Plain text only: no control characters besides line breaks and tabs.
                $value = (string) preg_replace('/[^\P{C}\n\t]/u', '', str_replace("\r\n", "\n", $run['t']));

                if ($value === '') {
                    continue;
                }

                $length += mb_strlen($value);
                $piece = ['t' => $value];

                foreach (['b', 'i', 'u'] as $mark) {
                    if (($run[$mark] ?? false) === true) {
                        $piece[$mark] = true;
                    }
                }

                // Join neighbours with the same marks, so the stored runs stay short.
                $last = array_key_last($clean);
                if ($last !== null && array_diff_key($clean[$last], ['t' => 1]) === array_diff_key($piece, ['t' => 1])) {
                    $clean[$last]['t'] .= $value;
                } else {
                    $clean[] = $piece;
                }
            }

            if ($length > self::MAX_KEY_TEXT) {
                throw ValidationException::withMessages(['manual' => 'One typed part is longer than '.self::MAX_KEY_TEXT.' characters.']);
            }

            $total += $length;
            // An emptied spot is kept as an empty list: it prints nothing.
            $text[$key] = $clean;
        }

        if ($total > self::MAX_TOTAL_TEXT) {
            throw ValidationException::withMessages(['manual' => 'The typed page is too long.']);
        }

        $hide = [];
        $rawHide = $input['hide'] ?? [];

        if (! is_array($rawHide) || count($rawHide) > 500) {
            throw ValidationException::withMessages(['manual' => 'The typed page could not be read.']);
        }

        foreach ($rawHide as $row) {
            if (! is_string($row) || preg_match(self::ROW, $row) !== 1 || (int) substr($row, 1) >= $rowCount) {
                throw ValidationException::withMessages(['manual' => 'A removed row is not on this quotation.']);
            }

            $hide[$row] = $row;
        }

        $add = [];
        $rawAdd = $input['add'] ?? [];

        if (! is_array($rawAdd) || count($rawAdd) > 500) {
            throw ValidationException::withMessages(['manual' => 'The typed page could not be read.']);
        }

        foreach ($rawAdd as $row => $count) {
            if (! is_string($row) || preg_match(self::ROW, $row) !== 1 || (int) substr($row, 1) >= $rowCount
                || ! is_int($count) || $count < 0 || $count > self::MAX_ADDED) {
                throw ValidationException::withMessages(['manual' => 'An added row is not on this quotation.']);
            }

            if ($count > 0) {
                $add[$row] = $count;
            }
        }

        if ($text === [] && $hide === [] && $add === []) {
            return null;
        }

        ksort($text);
        ksort($add);

        return ['text' => $text, 'hide' => array_values($hide), 'add' => $add];
    }

    public function isEmpty(): bool
    {
        return $this->text === [] && $this->hide === [] && $this->add === [];
    }

    public function has(string $key): bool
    {
        return array_key_exists($key, $this->text);
    }

    /** The typed text without marks, or null when the spot was not typed on. */
    public function plain(string $key): ?string
    {
        if (! $this->has($key)) {
            return null;
        }

        return implode('', array_column($this->text[$key], 't'));
    }

    /**
     * The spot as escaped HTML for the PDF: the typed runs with <strong>,
     * <em> and <u>, or the generated text when nothing was typed.
     */
    public function text(string $key, ?string $default): HtmlString
    {
        if (! $this->has($key)) {
            return new HtmlString(nl2br(e((string) $default)));
        }

        $html = '';

        foreach ($this->text[$key] as $run) {
            $piece = nl2br(e($run['t']));

            if ($run['u'] ?? false) {
                $piece = '<u>'.$piece.'</u>';
            }
            if ($run['i'] ?? false) {
                $piece = '<em>'.$piece.'</em>';
            }
            if ($run['b'] ?? false) {
                $piece = '<strong>'.$piece.'</strong>';
            }

            $html .= $piece;
        }

        return new HtmlString($html);
    }

    /** True when the spot was typed on and left empty: the PDF leaves it out. */
    public function emptied(string $key): bool
    {
        return $this->has($key) && $this->plain($key) === '';
    }

    public function hidden(string $row): bool
    {
        return in_array($row, $this->hide, true);
    }

    public function added(string $row): int
    {
        return $this->add[$row] ?? 0;
    }

    /** @return array<string, list<array{t: string, b?: true, i?: true, u?: true}>> */
    public function texts(): array
    {
        return $this->text;
    }

    /** @return list<string> */
    public function hiddenRows(): array
    {
        return $this->hide;
    }

    /** @return array<string, int> */
    public function addedRows(): array
    {
        return $this->add;
    }
}
