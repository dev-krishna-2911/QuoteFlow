<?php

use App\Models\AuditLog;
use App\Models\Customer;
use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\FeatureEntitlement;
use App\Models\Item;
use App\Models\QuotationImage;
use App\Models\QuotationItem;
use App\Models\Role;
use App\Models\User;
use App\Support\Feature;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

/*
 * Spec choices ("options"), specs that follow another spec's choice, the
 * one-file CSV layout, and pictures chosen with an import. Self-contained, so
 * the file also runs on its own.
 */

function soSetup(): array
{
    $department = Department::create(['name' => 'Industrial', 'status' => Department::STATUS_ACTIVE]);
    $role = Role::firstOrCreate(['slug' => Role::SALES_EXECUTIVE], ['name' => Role::SALES_EXECUTIVE]);
    $user = User::factory()->create(['email_verified_at' => now()]);
    $user->forceFill(['status' => User::STATUS_ACTIVE])->save();
    DepartmentMembership::create([
        'user_id' => $user->id,
        'department_id' => $department->id,
        'role_id' => $role->id,
        'status' => DepartmentMembership::STATUS_ACTIVE,
    ]);
    FeatureEntitlement::updateOrCreate(
        ['department_id' => $department->id, 'feature' => Feature::CSV_IMPORT],
        ['enabled' => true, 'changed_at' => now()],
    );

    return [$department, $user->refresh()];
}

function seOptionsPng(string $name): UploadedFile
{
    $image = imagecreatetruecolor(40, 30);
    ob_start();
    imagepng($image);

    return UploadedFile::fake()->createWithContent($name, (string) ob_get_clean());
}

function seFlatCsv(): UploadedFile
{
    $csv = "\xEF\xBB\xBF".implode("\n", [
        'Item name,Model / code,Category,Item type,Unit,Price,Description,Image,Section,Parameter,Value,Spec unit,Options,Follows,Key,Print',
        'Future X,FX,Metal laser cutting machine,Product,nos,,Fiber cutter,future-x.png,General,Brand,SLTL,,,,Yes,Yes',
        ',,,,,,,,Laser source,Laser power,6,kW,6 | 8 | 10,,Yes,Yes',
        ',,,,,,,,Cutting capacity,Mild steel thickness,"25 (1″)",mm,25 (1″) | 28 | 30,Laser power,No,Yes',
        ',,,,,,,,Cutting capacity,Stainless thickness,10,mm,10 | 12,Laser power,No,Yes',
        ',,,,,,,,Machine,Working area,3000 x 1500,mm,,,No,No',
        'Mark One,M1,Laser engraving machine,Product,nos,,Marker,missing.png,Laser source,Laser power,20,W,20 | 30 | 50,,Yes,Yes',
    ])."\n";

    return UploadedFile::fake()->createWithContent('machines.csv', $csv);
}

test('a one-file csv imports items with specs, choices, linked specs and chosen pictures', function () {
    Storage::fake(QuotationImage::DISK);
    [$department, $executive] = soSetup();

    $preview = $this->actingAs($executive)->postJson(route('sales-executive.items.import.preview'), [
        'file' => seFlatCsv(),
        'mode' => 'skip',
        'pictures' => [seOptionsPng('Future-X.PNG')],
    ])->assertOk()->assertJsonPath('counts', ['new' => 2, 'update' => 0, 'skip' => 0, 'error' => 0]);

    // A picture that was not chosen is a note, not a failure.
    expect($preview->json('problems'))->toBe(['Row 7: the picture "missing.png" was not chosen, so "Mark One" imports without it.']);
    expect(Item::query()->count())->toBe(0);

    $this->actingAs($executive)->postJson(route('sales-executive.items.import'), [
        'file' => seFlatCsv(),
        'mode' => 'skip',
        'pictures' => [seOptionsPng('Future-X.PNG')],
    ])->assertOk()->assertJsonPath('created', 2);

    $machine = Item::query()->where('code', 'FX')->with('specRows')->sole();
    $rows = $machine->specRows->keyBy('name');

    expect($machine->category)->toBe('Metal laser cutting machine')
        ->and($machine->image_id)->not->toBeNull()
        ->and($machine->specRows)->toHaveCount(5)
        ->and($rows['Laser power']->options)->toBe(['6', '8', '10'])
        ->and($rows['Laser power']->unit)->toBe('kW')
        ->and($rows['Laser power']->is_key)->toBeTrue()
        // Three values for three powers: follows the power.
        ->and($rows['Mild steel thickness']->follows)->toBe('Laser power')
        ->and($rows['Mild steel thickness']->options)->toBe(['25 (1″)', '28', '30'])
        // Two values for three powers cannot line up: kept as a plain choice, not linked.
        ->and($rows['Stainless thickness']->follows)->toBeNull()
        ->and($rows['Working area']->options)->toBeNull()
        ->and($rows['Working area']->is_printed)->toBeFalse();

    expect(Item::query()->where('code', 'M1')->sole()->image_id)->toBeNull();
});

test('a pictures upload that is not an image type is refused', function () {
    [$department, $executive] = soSetup();

    $this->actingAs($executive)->postJson(route('sales-executive.items.import.preview'), [
        'file' => seFlatCsv(),
        'mode' => 'skip',
        'pictures' => [UploadedFile::fake()->createWithContent('shell.php', '<?php echo 1;')],
    ])->assertStatus(422)->assertJsonValidationErrors('pictures.0');
});

test('item search filters by group, lists a whole group, and matches a spec on any of its choices', function () {
    [$department, $executive] = soSetup();
    Storage::fake(QuotationImage::DISK);

    $this->actingAs($executive)->postJson(route('sales-executive.items.import'), ['file' => seFlatCsv(), 'mode' => 'skip'])->assertOk();

    $this->actingAs($executive)->getJson(route('sales-executive.items.search', ['groups' => 1]))
        ->assertOk()
        ->assertJsonPath('groups', [
            ['name' => 'Laser engraving machine', 'count' => 1],
            ['name' => 'Metal laser cutting machine', 'count' => 1],
        ]);

    $this->actingAs($executive)->getJson(route('sales-executive.items.search', ['category' => 'Laser engraving machine', 'limit' => 100]))
        ->assertOk()
        ->assertJsonCount(1, 'items')
        ->assertJsonPath('items.0.code', 'M1');

    // "power >= 10 kw": the cutter offers 6, 8 and 10 kW, so its top choice passes; the 20-50 W marker does not.
    $this->actingAs($executive)->getJson(route('sales-executive.items.search', ['q' => 'power >= 10 kw']))
        ->assertOk()
        ->assertJsonCount(1, 'items')
        ->assertJsonPath('items.0.code', 'FX');
});

test('the item editor keeps spec choices and drops a follows that does not line up', function () {
    [$department, $executive] = soSetup();

    $this->actingAs($executive)->post(route('sales-executive.items.store'), [
        'name' => 'Future X 3 kW',
        'code' => 'FX-3015-3',
        'category' => 'Laser cutting machine',
        'item_type' => 'product',
        'unit' => 'nos',
        'price' => 2850000,
        'tax_rate' => 18,
        'spec_rows' => [
            ['section' => 'Laser source', 'name' => 'Laser power', 'value' => '3', 'unit' => 'kW', 'options' => ['3', '4', '6'], 'is_key' => true],
            ['section' => 'Cutting', 'name' => 'Thickness', 'value' => '20', 'unit' => 'mm', 'options' => '20 | 22 | 25', 'follows' => 'Laser power'],
            ['section' => 'Cutting', 'name' => 'Edge', 'value' => 'Clean', 'options' => ['Clean', 'Burr'], 'follows' => 'Laser power'],
            ['section' => 'Cutting', 'name' => 'Single', 'value' => 'x', 'options' => ['only one']],
        ],
    ])->assertSessionHasNoErrors();

    $rows = Item::query()->with('specRows')->sole()->specRows->keyBy('name');

    expect($rows['Laser power']->options)->toBe(['3', '4', '6'])
        ->and($rows['Thickness']->follows)->toBe('Laser power')
        ->and($rows['Edge']->follows)->toBeNull()
        ->and($rows['Edge']->options)->toBe(['Clean', 'Burr'])
        ->and($rows['Single']->options)->toBeNull();

    $json = $this->actingAs($executive)->getJson(route('sales-executive.items.json', Item::query()->sole()))->assertOk();
    expect($json->json('spec_rows.1.options'))->toBe(['20', '22', '25'])
        ->and($json->json('spec_rows.1.follows'))->toBe('Laser power');
});

test('the SLTL sample files import with no problems', function () {
    Storage::fake(QuotationImage::DISK);
    [$department, $executive] = soSetup();

    $folder = base_path('docs/import-samples/sltl');
    $pictures = collect(glob($folder.'/images/*.png'))
        ->map(fn (string $path): UploadedFile => new UploadedFile($path, basename($path), 'image/png', null, true))
        ->all();

    foreach (['sltl-metal-laser-cutting-machines.csv' => 8, 'sltl-laser-engraving-machines.csv' => 7] as $name => $count) {
        $file = new UploadedFile($folder.'/'.$name, $name, 'text/csv', null, true);
        $response = $this->actingAs($executive)->postJson(route('sales-executive.items.import'), ['file' => $file, 'mode' => 'skip', 'pictures' => $pictures])
            ->assertOk()
            ->assertJsonPath('created', $count)
            ->assertJsonPath('errors', 0);
        expect($response->json('message'))->toContain((string) $count.' added');
    }

    $items = Item::query()->with('specRows')->get();
    expect($items)->toHaveCount(15)
        ->and($items->whereNull('image_id'))->toHaveCount(0)
        ->and($items->where('category', 'Metal laser cutting machine'))->toHaveCount(8)
        ->and($items->where('category', 'Laser engraving machine'))->toHaveCount(7);

    $futureX = $items->firstWhere('code', 'FUTURE-X');
    $power = $futureX->specRows->firstWhere('name', 'Laser power');
    expect($power->option_prices)->toEqual([58000, 72000, 88000, 108000, 135000, 185000, 275000])
        ->and($futureX->startingPrice())->toBe(58000.0)
        ->and($items->firstWhere('code', 'NEO')->priceFor([['name' => 'Laser power', 'value' => '50'], ['name' => 'Stand', 'value' => 'With Table']]))->toBe(6650.0)
        ->and($items->firstWhere('code', 'CARBON')->price)->toEqual(3200);

    expect($power->options)->toBe(['6', '8', '10', '12', '15', '20', '30'])
        ->and($futureX->specRows->where('follows', 'Laser power')->count())->toBe(7)
        ->and($futureX->specRows->firstWhere('name', 'Brand')->value)->toBe('SLTL');
});

test('deleting a whole category needs the password, removes only that category here, and can be undone', function () {
    [$department, $executive] = soSetup();
    $other = Department::create(['name' => 'Other', 'status' => Department::STATUS_ACTIVE]);

    $make = fn (Department $on, string $name, string $category) => Item::create(['department_id' => $on->id, 'name' => $name, 'category' => $category, 'price' => 1]);
    $a = $make($department, 'Marker A', 'Engraving');
    $b = $make($department, 'Marker B', 'Engraving');
    $archived = $make($department, 'Marker C', 'Engraving');
    $archived->forceFill(['archived_at' => now()])->save();
    $keep = $make($department, 'Cutter', 'Cutting');
    $theirs = $make($other, 'Their marker', 'Engraving');

    $url = route('sales-executive.items.destroy-category');

    // Wrong or missing password: nothing is deleted.
    $this->actingAs($executive)->post($url, ['category' => 'Engraving', 'password' => 'wrong'])->assertSessionHasErrors('password');
    $this->actingAs($executive)->post($url, ['category' => 'Engraving'])->assertSessionHasErrors('password');
    expect(Item::query()->count())->toBe(5);

    // An empty category is refused.
    $this->actingAs($executive)->post($url, ['category' => 'Nothing here', 'password' => 'password'])->assertSessionHasErrors('category');

    // The right password: this department's category goes, archived item included.
    $this->actingAs($executive)->post($url, ['category' => 'Engraving', 'password' => 'password'])
        ->assertRedirect(route('sales-executive.items.index'))
        ->assertSessionHasNoErrors();

    expect(Item::query()->pluck('id')->all())->toEqualCanonicalizing([$keep->id, $theirs->id])
        ->and(Item::onlyTrashed()->count())->toBe(3);
    expect(AuditLog::query()->where('action', 'item.category_deleted')->where('department_id', $department->id)->exists())->toBeTrue();

    // Undo brings every one back.
    $this->actingAs($executive)->post(route('sales-executive.items.undo-delete'), ['ids' => [$a->id, $b->id, $archived->id]])->assertSessionHasNoErrors();
    expect(Item::query()->where('department_id', $department->id)->where('category', 'Engraving')->count())->toBe(3);
});

test('choices carry prices: bad prices are refused and a fixed price item is priced from the choices on the server', function () {
    [$department, $executive] = soSetup();

    $rows = [
        ['name' => 'Laser power', 'value' => '20', 'unit' => 'W', 'options' => '20 | 30 | 50', 'option_prices' => '4200 | 4900 | 6300', 'is_key' => true],
        ['name' => 'Stand', 'value' => 'No table', 'options' => 'No table | Table', 'option_prices' => '0 | 350'],
    ];

    $this->actingAs($executive)->post(route('sales-executive.items.store'), [
        'name' => 'Broken', 'spec_rows' => [['name' => 'Laser power', 'options' => '20 | 30', 'option_prices' => '1 | x']],
    ])->assertSessionHasErrors('spec_rows.0');
    $this->actingAs($executive)->post(route('sales-executive.items.store'), [
        'name' => 'Short', 'spec_rows' => [['name' => 'Laser power', 'options' => '20 | 30', 'option_prices' => '1']],
    ])->assertSessionHasErrors('spec_rows.0');

    $this->actingAs($executive)->post(route('sales-executive.items.store'), [
        'name' => 'Marker', 'code' => 'MK', 'price' => 100, 'spec_rows' => $rows,
    ])->assertSessionHasNoErrors();
    Item::query()->where('code', 'MK')->firstOrFail()->forceFill(['fixed_price' => true])->save();

    $item = Item::query()->where('code', 'MK')->firstOrFail();
    expect($item->specRows->firstWhere('name', 'Laser power')->option_prices)->toEqual([4200, 4900, 6300])
        ->and($item->priceFor([['name' => 'Laser power', 'value' => '30'], ['name' => 'Stand', 'value' => 'Table']]))->toBe(5350.0)
        ->and($item->priceFor([]))->toBe(100.0);

    $payload = [
        'title' => 'Priced', 'currency' => 'USD', 'issue_date' => now()->toDateString(), 'customer_id' => Customer::create(['department_id' => $department->id, 'name' => 'Buyer'])->id, 'assigned_to' => $executive->id,
        'items' => [[
            'line_type' => 'item', 'item_id' => $item->id, 'quantity' => 2, 'unit_price' => 1, 'tax_rate' => 0,
            'spec_rows' => [['name' => 'Laser power', 'value' => '50', 'unit' => 'W'], ['name' => 'Stand', 'value' => 'Table']],
        ]],
    ];
    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), $payload)->assertSessionHasNoErrors();

    $line = QuotationItem::query()->where('item_id', $item->id)->firstOrFail();
    expect((float) $line->unit_price)->toBe(6750.0)
        ->and((float) $line->line_subtotal)->toBe(13500.0);
});

test('one ZIP with the CSV and its pictures imports the items with their pictures', function () {
    Storage::fake(QuotationImage::DISK);
    [$department, $executive] = soSetup();

    $zip = base_path('docs/import-samples/sltl/sltl-laser-engraving-machines.zip');
    $this->actingAs($executive)->postJson(route('sales-executive.items.import'), [
        'file' => new UploadedFile($zip, 'engraving.zip', 'application/zip', null, true),
        'mode' => 'skip',
    ])->assertOk()->assertJsonPath('created', 7)->assertJsonPath('errors', 0);

    $items = Item::query()->get();
    expect($items)->toHaveCount(7)->and($items->whereNull('image_id'))->toHaveCount(0);

    $empty = tempnam(sys_get_temp_dir(), 'zip');
    $archive = new ZipArchive;
    $archive->open($empty, ZipArchive::OVERWRITE);
    $archive->addFromString('notes.txt.bak', 'nothing here');
    $archive->close();
    $this->actingAs($executive)->postJson(route('sales-executive.items.import'), [
        'file' => new UploadedFile($empty, 'empty.zip', 'application/zip', null, true),
        'mode' => 'skip',
    ])->assertStatus(422)->assertJsonValidationErrors('file');
});

test('a spec is a price factor only when the imported prices are above zero', function () {
    [$department, $executive] = soSetup();

    $this->actingAs($executive)->post(route('sales-executive.items.store'), [
        'name' => 'Flat', 'code' => 'FLAT', 'price' => 10, 'spec_rows' => [
            ['name' => 'Colour', 'value' => 'Red', 'options' => 'Red | Blue', 'option_prices' => '0 | 0'],
            ['name' => 'Size', 'value' => 'S', 'options' => 'S | L', 'option_prices' => '0 | 25'],
        ],
    ])->assertSessionHasNoErrors();

    $item = Item::query()->where('code', 'FLAT')->firstOrFail();
    expect($item->specRows->firstWhere('name', 'Colour')->option_prices)->toBeNull()
        ->and($item->specRows->firstWhere('name', 'Size')->option_prices)->toEqual([0, 25])
        ->and($item->hasOptionPrices())->toBeTrue()
        ->and($item->startingPrice())->toBe(10.0);
});
