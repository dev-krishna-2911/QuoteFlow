<?php

namespace App\Actions\SalesExecutive;

use App\Models\Item;

/** One Items row of an import, while it is read and checked (ItemImporter). */
final class ItemImportEntry
{
    /** @var 'new'|'update'|'skip'|'error' */
    public string $status = 'new';

    /** @var list<string> */
    public array $reasons = [];

    public int $specCount = 0;

    /** @var list<array<string, mixed>> Sub-products; "file_child" names another entry. */
    public array $subs = [];

    public bool $hasSpecs = false;

    /** The picture file named in the "Image" column. */
    public ?string $imageName = null;

    public bool $hasSubs = false;

    /** Some sub-products came from a Sub-products sheet (they replace the saved ones). */
    public bool $subsFromSheet = false;

    /** A saved item that is not in the file, here only to take new sub-products. */
    public bool $onlyLinks = false;

    /** @var list<string> Main items this line is a sub-product of ("Sub-product of"). */
    public array $partOf = [];

    /**
     * @param  array<string, mixed>  $input  The editor's input for ItemLibrary::normalize().
     */
    public function __construct(
        public readonly string $key,
        public readonly int $row,
        public readonly string $name,
        public readonly ?string $code,
        public array $input,
        public readonly ?Item $existing,
    ) {}

    /**
     * @return array{row: int, name: string, code: ?string, status: 'new'|'update'|'skip'|'error', reasons: list<string>, specs: int, subs: int, part_of: list<string>, only_links: bool}
     */
    public function toArray(): array
    {
        return [
            'row' => $this->row,
            'name' => $this->name,
            'code' => $this->code,
            'status' => $this->status,
            'reasons' => $this->reasons,
            'specs' => $this->specCount,
            'subs' => count($this->subs),
            'part_of' => array_values(array_unique($this->partOf)),
            'only_links' => $this->onlyLinks,
        ];
    }
}
