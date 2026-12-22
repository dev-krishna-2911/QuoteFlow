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
use Tests\Support\XlsxFixture;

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
            ['name' => 'Laser engraving machine', 'count' => 1, 'types' => ['product']],
            ['name' => 'Metal laser cutting machine', 'count' => 1, 'types' => ['product']],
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

test('the sample consumables import and can be listed by type', function () {
    [$department, $executive] = soSetup();

    $file = base_path('docs/import-samples/sltl/sltl-laser-consumables.csv');
    $this->actingAs($executive)->postJson(route('sales-executive.items.import'), [
        'file' => new UploadedFile($file, 'consumables.csv', 'text/csv', null, true),
        'mode' => 'skip',
    ])->assertOk()->assertJsonPath('created', 6)->assertJsonPath('errors', 0);
    Item::create(['department_id' => $department->id, 'name' => 'Machine', 'item_type' => 'product', 'price' => 1]);

    $this->actingAs($executive)->getJson(route('sales-executive.items.search', ['type' => 'consumable', 'limit' => 100]))
        ->assertOk()->assertJsonCount(6, 'items');
});

test('one line can hide its picture, which is saved and kept from the customer link', function () {
    [$department, $executive] = soSetup();

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'title' => 'Hidden picture', 'currency' => 'USD', 'assigned_to' => $executive->id,
        'issue_date' => now()->toDateString(),
        'customer_id' => Customer::create(['department_id' => $department->id, 'name' => 'Buyer'])->id,
        'items' => [
            ['line_type' => 'custom', 'name' => 'Shown', 'quantity' => 1, 'unit_price' => 5],
            ['line_type' => 'custom', 'name' => 'Hidden', 'quantity' => 1, 'unit_price' => 5, 'hide_image' => true],
        ],
    ])->assertSessionHasNoErrors();

    $lines = QuotationItem::query()->orderBy('id')->get();
    expect($lines->pluck('hide_image')->all())->toBe([false, true]);
});

test('the sample price ranges import, and a quotation price must stay inside them', function () {
    Storage::fake(QuotationImage::DISK);
    [$department, $executive] = soSetup();

    foreach (['sltl-laser-engraving-machines.zip', 'sltl-laser-consumables.zip'] as $name) {
        $path = base_path('docs/import-samples/sltl/'.$name);
        $this->actingAs($executive)->postJson(route('sales-executive.items.import'), [
            'file' => new UploadedFile($path, $name, null, null, true),
            'mode' => 'skip',
        ])->assertOk()->assertJsonPath('errors', 0);
    }

    $neo = Item::query()->where('code', 'NEO')->with('specRows')->firstOrFail();
    $picked = [['name' => 'Laser power', 'value' => '50', 'unit' => 'W'], ['name' => 'Stand', 'value' => 'With Table'], ['name' => 'Brand', 'value' => 'SLTL']];
    $lens = Item::query()->where('code', 'LENS-FOCUS')->firstOrFail();

    // 50 W with a table: 6300 + 350, between 5700 + 320 and 6900 + 380.
    expect($neo->priceRange($picked))->toBe(['min' => 6020.0, 'max' => 7280.0])
        ->and([(float) $lens->min_price, (float) $lens->max_price])->toBe([200.0, 240.0]);

    $this->actingAs($executive)->getJson(route('sales-executive.items.search', ['groups' => 1]))
        ->assertOk()->assertJsonPath('types', ['consumable', 'product']);

    $payload = fn (float $price, float $extra): array => [
        'title' => 'Ranged', 'currency' => 'USD', 'issue_date' => now()->toDateString(), 'assigned_to' => $executive->id,
        'customer_id' => Customer::firstOrCreate(['department_id' => $department->id, 'name' => 'Buyer'])->id,
        'items' => [[
            'line_type' => 'item', 'item_id' => $neo->id, 'quantity' => 1, 'unit_price' => $price, 'spec_rows' => $picked,
            'extras' => [['child_item_id' => $lens->id, 'name' => $lens->name, 'unit_price' => $extra, 'chosen' => true]],
        ]],
    ];
    $store = fn (float $price, float $extra) => $this->actingAs($executive)->post(route('sales-executive.quotations.store'), $payload($price, $extra));

    $store(6000, 220)->assertSessionHasErrors('items.0.unit_price');
    $store(7300, 220)->assertSessionHasErrors('items.0.unit_price');
    $store(6500, 100)->assertSessionHasErrors('items.0.extras.0');
    expect(QuotationItem::query()->count())->toBe(0);

    // 6,500 less 10% is under the lowest price of 6,020.
    $discounted = $payload(6500, 220);
    $discounted['items'][0]['discount_percent'] = 10;
    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), $discounted)
        ->assertSessionHasErrors('items.0.discount_percent');

    $store(6020, 240)->assertSessionHasNoErrors();
    expect((float) QuotationItem::query()->where('item_id', $neo->id)->value('unit_price'))->toBe(6020.0)
        // The consumable's picture is saved on its sub-line.
        ->and(QuotationItem::query()->where('item_id', $lens->id)->value('image_id'))->toBe($lens->image_id)
        ->and($lens->image_id)->not->toBeNull();

    // A consumable's own picture can be kept off the quotation.
    $hidden = $payload(6020, 240);
    $hidden['title'] = 'Hidden extra';
    $hidden['items'][0]['extras'][0]['hide_image'] = true;
    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), $hidden)->assertSessionHasNoErrors();
    expect(QuotationItem::query()->where('item_id', $lens->id)->latest('id')->firstOrFail()->hide_image)->toBeTrue();
});

test('a reopened quotation is given the price range of its items', function () {
    [$department, $executive] = soSetup();
    $item = Item::create(['department_id' => $department->id, 'name' => 'Lens', 'item_type' => 'consumable', 'price' => 220, 'min_price' => 200, 'max_price' => 240]);

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'title' => 'Range', 'currency' => 'USD', 'issue_date' => now()->toDateString(), 'assigned_to' => $executive->id,
        'customer_id' => Customer::create(['department_id' => $department->id, 'name' => 'Buyer'])->id,
        'items' => [['line_type' => 'item', 'item_id' => $item->id, 'name' => 'Lens', 'quantity' => 1, 'unit_price' => 210]],
    ])->assertSessionHasNoErrors();

    $quotation = QuotationItem::query()->firstOrFail()->quotation_id;
    $this->actingAs($executive)->get(route('sales-executive.quotations.edit', $quotation))
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where('quotation.items.0.price_bounds.min', 200)
            ->where('quotation.items.0.price_bounds.max', 240));
});

test('items are found by brand, their own or from the Brand spec, and it stays off the quotation', function () {
    [$department, $executive] = soSetup();
    $this->actingAs($executive)->post(route('sales-executive.items.store'), ['name' => 'Own', 'code' => 'OWN', 'brand' => 'Raytools', 'price' => 10])->assertSessionHasNoErrors();
    $this->actingAs($executive)->post(route('sales-executive.items.store'), ['name' => 'Spec', 'price' => 10, 'spec_rows' => [['name' => 'Brand', 'value' => 'SLTL']]])->assertSessionHasNoErrors();

    $this->actingAs($executive)->getJson(route('sales-executive.items.search', ['groups' => 1]))
        ->assertOk()->assertJsonPath('brands', ['Raytools', 'SLTL']);
    $this->actingAs($executive)->getJson(route('sales-executive.items.search', ['brand' => 'sltl']))
        ->assertOk()->assertJsonCount(1, 'items')->assertJsonPath('items.0.name', 'Spec');
    $this->actingAs($executive)->get(route('sales-executive.items.index', ['brand' => 'raytools']))
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where('brands', ['Raytools', 'SLTL'])
            ->where('filters.brand', 'Raytools')
            ->has('items', 1)
            ->where('items.0.brand', 'Raytools'));
    $this->actingAs($executive)->getJson(route('sales-executive.items.search', ['q' => 'raytools']))
        ->assertOk()->assertJsonPath('items.0.name', 'Own');

    $item = Item::query()->where('code', 'OWN')->firstOrFail();
    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'title' => 'Brand', 'currency' => 'USD', 'issue_date' => now()->toDateString(), 'assigned_to' => $executive->id,
        'customer_id' => Customer::create(['department_id' => $department->id, 'name' => 'Buyer'])->id,
        'items' => [['line_type' => 'item', 'item_id' => $item->id, 'name' => 'Own', 'quantity' => 1, 'unit_price' => 10]],
    ])->assertSessionHasNoErrors();

    expect(QuotationItem::query()->firstOrFail()->toJson())->not->toContain('Raytools');
});

test('a new item in a category starts with the fields that category uses', function () {
    [, $executive] = soSetup();
    foreach (['A' => ['Power', 'Area'], 'B' => ['Power', 'Area'], 'C' => ['Power', 'Rare']] as $name => $fields) {
        $this->actingAs($executive)->post(route('sales-executive.items.store'), [
            'name' => $name, 'category' => 'Markers', 'unit' => 'set', 'price' => 5,
            'spec_rows' => array_map(fn (string $field): array => ['section' => 'Main', 'name' => $field, 'value' => '1', 'unit' => 'W'], $fields),
        ])->assertSessionHasNoErrors();
    }

    $this->actingAs($executive)->get(route('sales-executive.items.create', ['category' => 'Markers']))
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where('categoryFormat.count', 3)
            ->where('categoryFormat.unit', 'set')
            // "Rare" is on one item of three, so it is left out.
            ->has('categoryFormat.rows', 2)
            ->where('categoryFormat.rows.0.name', 'Power')
            ->missing('categoryFormat.rows.0.value'));
});

test('the sample brand choices find an item by any brand and price the chosen one', function () {
    Storage::fake(QuotationImage::DISK);
    [$department, $executive] = soSetup();
    $path = base_path('docs/import-samples/sltl/sltl-laser-consumables.zip');
    $this->actingAs($executive)->postJson(route('sales-executive.items.import'), [
        'file' => new UploadedFile($path, 'c.zip', 'application/zip', null, true), 'mode' => 'skip',
    ])->assertOk()->assertJsonPath('errors', 0);

    $lens = Item::query()->where('code', 'LENS-FOCUS')->with('specRows')->firstOrFail();
    $b = [['name' => 'Brand', 'value' => 'Brand B']];
    expect($lens->brands())->toBe(['SLTL', 'Brand B', 'Brand C'])
        ->and($lens->priceFor($b))->toBeGreaterThan($lens->priceFor([['name' => 'Brand', 'value' => 'SLTL']]));

    $this->actingAs($executive)->getJson(route('sales-executive.items.search', ['brand' => 'brand c', 'limit' => 100]))
        ->assertOk()->assertJsonCount(6, 'items');

    $store = fn (float $price) => $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'title' => 'Brand price', 'currency' => 'USD', 'issue_date' => now()->toDateString(), 'assigned_to' => $executive->id,
        'customer_id' => Customer::firstOrCreate(['department_id' => $department->id, 'name' => 'Buyer'])->id,
        'items' => [['line_type' => 'item', 'item_id' => $lens->id, 'name' => $lens->name, 'quantity' => 1, 'unit_price' => $price, 'spec_rows' => $b]],
    ]);
    // Brand B's lowest price is above the SLTL lowest price.
    $store($lens->priceRange($b)['min'] - 1)->assertSessionHasErrors('items.0.unit_price');
    $store($lens->priceRange($b)['min'])->assertSessionHasNoErrors();

    // The same brand choice on a consumable added under another item.
    $machine = Item::create(['department_id' => $department->id, 'name' => 'Machine', 'item_type' => 'product', 'price' => 100]);
    $under = fn (string $brand, float $price) => $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'title' => 'Under', 'currency' => 'USD', 'issue_date' => now()->toDateString(), 'assigned_to' => $executive->id,
        'customer_id' => Customer::query()->value('id'),
        'items' => [['line_type' => 'item', 'item_id' => $machine->id, 'name' => 'Machine', 'quantity' => 1, 'unit_price' => 100,
            'extras' => [['child_item_id' => $lens->id, 'name' => $lens->name, 'unit_price' => $price, 'chosen' => true, 'brand' => $brand]]]],
    ]);
    $range = $lens->priceRange($b);
    $under('Nobody', $range['min'])->assertSessionHasErrors('items.0.extras.0');
    $under('Brand B', $range['max'] + 1)->assertSessionHasErrors('items.0.extras.0');
    $under('Brand B', $range['max'])->assertSessionHasNoErrors();

    $sub = QuotationItem::query()->where('item_id', $lens->id)->whereNotNull('parent_id')->firstOrFail();
    expect($sub->description)->toBe('Brand: Brand B');
});

/*
 * Any layout: sub-products on the item's own line, unknown columns kept as
 * specs, a title above the headings, and columns chosen in the preview.
 */

function soCsv(string $name, array $lines): UploadedFile
{
    return UploadedFile::fake()->createWithContent($name, implode("\n", $lines)."\n");
}

function soImport($test, User $user, UploadedFile $file, string $mode = 'skip', ?array $columns = null)
{
    $body = ['file' => $file, 'mode' => $mode];
    if ($columns !== null) {
        $body['columns'] = json_encode($columns);
    }

    return $test->actingAs($user)->postJson(route('sales-executive.items.import'), $body);
}

function soPreview($test, User $user, UploadedFile $file, string $mode = 'skip', ?array $columns = null)
{
    $body = ['file' => $file, 'mode' => $mode];
    if ($columns !== null) {
        $body['columns'] = json_encode($columns);
    }

    return $test->actingAs($user)->postJson(route('sales-executive.items.import.preview'), $body);
}

test('a csv links sub-products on their own line, keeps unknown columns as specs and skips a title row', function () {
    [, $executive] = soSetup();
    $file = fn () => soCsv('optics.csv', [
        'Laser optics price list 2026',
        'S.No,Item name,Model / code,Item type,Unit,Price (INR),GST %,Warranty,Section,Parameter,Value,Sub-product of,Role,Qty',
        '1,Focusing lens,LENS-FOCUS,Consumable,nos,220,18,6 months,Optics,Focal length,150 mm,,,',
        '2,Protective lens window,LENS-PROT,Consumable,set,,18,,Optics,Diameter,30 mm,LENS-FOCUS,Included,2',
        '3,Optics cleaning kit,CLEAN-KIT,Consumable,set,40,18,,Kit,Contents,Swabs,LENS-FOCUS | NOZZLE-10,Optional,1',
        '4,Laser cutting nozzle,NOZZLE-10,Consumable,set,15,18,,Nozzle,Nozzle size,1.5 mm,,,',
    ]);

    $preview = soPreview($this, $executive, $file())->assertOk()
        ->assertJsonPath('counts', ['new' => 4, 'update' => 0, 'skip' => 0, 'error' => 0])
        ->assertJsonPath('header_row', 2)
        ->assertJsonPath('needs_name', false);
    $fields = collect($preview->json('columns'))->pluck('field', 'heading');
    expect($fields['S.No'])->toBe('')
        ->and($fields['Price (INR)'])->toBe('price')
        ->and($fields['Warranty'])->toBe('spec')
        ->and($fields['Sub-product of'])->toBe('sub_of')
        ->and($fields['Qty'])->toBe('sub_qty')
        ->and(collect($preview->json('rows'))->firstWhere('code', 'CLEAN-KIT')['part_of'])->toBe(['LENS-FOCUS', 'NOZZLE-10']);
    expect(Item::query()->count())->toBe(0);

    soImport($this, $executive, $file())->assertOk()->assertJsonPath('created', 4)->assertJsonPath('errors', 0);

    $lens = Item::query()->where('code', 'LENS-FOCUS')->with(['subProducts', 'specRows'])->sole();
    $subs = $lens->subProducts->keyBy('name');
    expect($subs)->toHaveCount(2)
        ->and($subs['Protective lens window']->role)->toBe('included')
        ->and($subs['Protective lens window']->quantity)->toBe(2)
        ->and($subs['Protective lens window']->child_item_id)->toBe(Item::query()->where('code', 'LENS-PROT')->value('id'))
        ->and($subs['Optics cleaning kit']->role)->toBe('optional')
        ->and((float) $subs['Optics cleaning kit']->price)->toBe(40.0)
        ->and($subs['Optics cleaning kit']->label)->toBe('consumable')
        ->and($lens->price)->toEqual(220)
        ->and($lens->specRows->firstWhere('name', 'Warranty')?->value)->toBe('6 months')
        ->and($lens->specRows->firstWhere('name', 'Focal length')?->value)->toBe('150 mm')
        ->and($lens->specRows->firstWhere('name', 'S.No'))->toBeNull();
    expect(Item::query()->where('code', 'NOZZLE-10')->sole()->subProducts()->pluck('name')->all())->toBe(['Optics cleaning kit']);

    // Importing the same file again with Update refreshes the links, never doubles them.
    soImport($this, $executive, $file(), 'update')->assertOk()->assertJsonPath('errors', 0);
    expect($lens->fresh()->subProducts()->count())->toBe(2)
        ->and($lens->fresh()->specRows()->where('name', 'Warranty')->count())->toBe(1);
});

test('sub-product lines with an unknown main item, the item itself or a loop are problems', function () {
    [, $executive] = soSetup();
    $file = soCsv('bad.csv', [
        'Item name,Code,Price,Sub-product of',
        'Ghost child,GHOST,10,NOPE-1',
        'Selfie,SELF,10,SELF',
        'Loop A,LOOP-A,10,LOOP-B',
        'Loop B,LOOP-B,10,LOOP-A',
        'Fine,FINE,10,',
    ]);

    $rows = collect(soPreview($this, $executive, $file)->assertOk()
        ->assertJsonPath('counts', ['new' => 1, 'update' => 0, 'skip' => 0, 'error' => 4])
        ->json('rows'))->keyBy('code');

    expect($rows['GHOST']['reasons'][0])->toContain('no item with this code or name')
        ->and($rows['SELF']['reasons'])->toContain('An item cannot be a sub-product of itself')
        ->and($rows['LOOP-A']['reasons'][0])->toContain('contain each other');
});

test('a saved main item gets new sub-products only on update, keeping the ones it has', function () {
    [$department, $executive] = soSetup();
    $machine = Item::query()->create(['department_id' => $department->id, 'name' => 'Fiber laser', 'code' => 'FLC-3015', 'item_type' => 'product', 'unit' => 'nos', 'price' => 1000, 'tax_rate' => 18, 'version' => 1]);
    $machine->subProducts()->create(['name' => 'Water chiller', 'role' => 'included', 'label' => 'accessory', 'quantity' => 1, 'follows_main' => true, 'default_on' => false, 'price' => 0, 'tax_rate' => 0, 'sort_order' => 0]);
    $file = fn () => soCsv('extras.csv', [
        'Item name,Code,Price,Sub-product of,Role',
        'Fume extractor,FUME-1,650,FLC-3015,Optional',
    ]);

    $preview = soPreview($this, $executive, $file())->assertOk()
        ->assertJsonPath('counts', ['new' => 1, 'update' => 0, 'skip' => 1, 'error' => 0]);
    expect($preview->json('problems.0'))->toContain('Choose "Update it from the file"');
    soImport($this, $executive, $file())->assertOk();
    expect($machine->fresh()->subProducts()->pluck('name')->all())->toBe(['Water chiller']);

    // The extractor itself was saved by the first import, so both are updated.
    soImport($this, $executive, $file(), 'update')->assertOk()->assertJsonPath('updated', 2);
    $subs = $machine->fresh()->subProducts()->orderBy('sort_order')->get();
    expect($subs->pluck('name')->all())->toBe(['Water chiller', 'Fume extractor'])
        ->and((float) $subs[1]->price)->toBe(650.0)
        ->and($subs[1]->child_item_id)->toBe(Item::query()->where('code', 'FUME-1')->value('id'));
});

test('the columns can be chosen in the preview when no heading names the item', function () {
    [, $executive] = soSetup();
    $file = fn () => soCsv('odd.csv', [
        'Equipment,Charges,Colour',
        'Chiller,95000,Blue',
    ]);

    soPreview($this, $executive, $file())->assertOk()
        ->assertJsonPath('needs_name', true)
        ->assertJsonPath('columns.0.heading', 'Equipment')
        ->assertJsonPath('columns.0.example', 'Chiller')
        ->assertJsonPath('rows', []);
    soImport($this, $executive, $file())->assertUnprocessable()->assertJsonValidationErrors('file');

    $choice = ['name', 'price', ''];
    soPreview($this, $executive, $file(), 'skip', $choice)->assertOk()->assertJsonPath('counts.new', 1);
    soImport($this, $executive, $file(), 'skip', $choice)->assertOk()->assertJsonPath('created', 1);
    $item = Item::query()->with('specRows')->sole();
    expect($item->name)->toBe('Chiller')->and($item->price)->toEqual(95000)->and($item->specRows)->toHaveCount(0);

    // Made-up choices are refused.
    soPreview($this, $executive, $file(), 'skip', ['name', 'drop_table', ''])->assertUnprocessable()->assertJsonValidationErrors('columns');
});

test('an excel file can use a sub-products sheet and the sub-product column together', function () {
    [, $executive] = soSetup();
    $path = XlsxFixture::make([
        'Items' => [
            ['Item name', 'Model / code', 'Price', 'Sub-product of', 'Role'],
            ['Fiber laser', 'FLC-3015', 1000, null, null],
            ['Water chiller', 'CH-3000', 95, null, null],
            ['Fume extractor', 'FUME-1', 65, 'FLC-3015', 'Optional'],
        ],
        'Sub-products' => [
            ['Main code', 'Sub code or name', 'Role', 'Qty'],
            ['FLC-3015', 'CH-3000', 'Included', 1],
        ],
    ]);

    $this->actingAs($executive)->postJson(route('sales-executive.items.import'), [
        'file' => new UploadedFile($path, 'machines.xlsx', null, null, true),
        'mode' => 'skip',
    ])->assertOk()->assertJsonPath('created', 3)->assertJsonPath('errors', 0);

    $ids = Item::query()->pluck('id', 'code');
    $subs = Item::query()->where('code', 'FLC-3015')->sole()->subProducts()->get()->keyBy('child_item_id');
    expect($subs)->toHaveCount(2)
        ->and($subs[$ids['FUME-1']]->role)->toBe('optional')
        ->and($subs[$ids['CH-3000']]->role)->toBe('included');
});

test('the website services sample imports with its add-ons linked to each package', function () {
    [, $executive] = soSetup();
    $path = base_path('docs/website-services.csv');

    $preview = soPreview($this, $executive, new UploadedFile($path, 'website-services.csv', 'text/csv', null, true))->assertOk();
    expect($preview->json('problems'))->toBe([])
        ->and($preview->json('counts'))->toBe(['new' => 19, 'update' => 0, 'skip' => 0, 'error' => 0]);

    soImport($this, $executive, new UploadedFile($path, 'website-services.csv', 'text/csv', null, true))
        ->assertOk()->assertJsonPath('created', 19)->assertJsonPath('errors', 0);

    $items = Item::query()->with(['subProducts.childItem', 'specRows'])->get()->keyBy('code');
    $links = fn (string $code, string $role): array => $items[$code]->subProducts->where('role', $role)->map(fn ($sub) => $sub->childItem?->code)->sort()->values()->all();

    expect($links('WEB-ECOM', 'included'))->toBe(['DOMAIN-1Y', 'HOST-1Y', 'PAY-GATEWAY', 'SEO-BASIC', 'SSL-1Y'])
        ->and($links('WEB-BASIC', 'included'))->toBe(['DOMAIN-1Y'])
        ->and($links('WEB-BASIC', 'optional'))->toContain('LOGO', 'AMC-1Y', 'EMAIL-5')
        ->and($links('WEB-LANDING', 'optional'))->toBe(['EMAIL-5', 'LOGO', 'WA-CHAT'])
        ->and($items['WEB-APP']->min_price)->toEqual(150000)
        ->and($items['WEB-ECOM']->specRows->firstWhere('name', 'Payment gateway')->value)->toBe('Razorpay / PayU / Stripe')
        ->and((float) $items['WEB-BASIC']->subProducts->firstWhere('child_item_id', $items['LOGO']->id)->price)->toBe(5000.0)
        ->and($items['CONTENT-PAGE']->item_type)->toBe('service');
});
