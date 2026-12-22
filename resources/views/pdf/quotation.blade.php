<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    {{-- The layout snapshot decides the heading, colour, section order and columns. --}}
    @php($layout = $quotation->layoutDesign())
    @php($accent = $layout['accent_color'])
    @php($columns = $layout['columns'])
    {{-- GST shown split: CGST and SGST get a column each (IGST one), rate over amount. --}}
    @php($gstIntra = $quotation->gst_split === \App\Models\Quotation::GST_INTRA)
    @php($gstSplit = $quotation->gst_split !== null)
    @php($colspan = count($columns) + ($gstIntra && in_array('tax', $columns, true) ? 1 : 0))
    @php($descriptionColumn = in_array('description', $columns, true))
    {{-- Items-library lines: main rows, chosen extras (1.1), included supply and specs. --}}
    @php($arranged = $quotation->arrangedLines())
    @php($options = $layout['options'])
    @php($totalsOn = (bool) (collect($layout['sections'])->firstWhere('key', 'totals')['enabled'] ?? false))
    {{-- Own letterhead (E2): page pictures by use, read from the private disk. --}}
    @php($own = $layout['design'])
    @php($designPages = \App\Models\QuotationLayout::designPages($layout))
    @php($designImages = $own === null ? collect() : \App\Models\QuotationImage::query()->where('department_id', $quotation->department_id)->whereIn('id', $designPages['all'])->get()->keyBy('id'))
    @php($pageStore = app(\App\Actions\SalesExecutive\QuotationImageStore::class))
    @php($designUri = fn (?int $id): ?string => $id === null ? null : $pageStore->dataUri($designImages->get($id)))
    @php($showCompany = $own === null || $own['print_company'])
    {{-- "From" part (P5): the profile copy taken when the quotation was made. --}}
    @php($from = $quotation->fromDetails($company))
    {{-- Hand edits (E4): typed spots replace the generated text; text() escapes every run. --}}
    @php($hand = $quotation->handEdits())
    @php($handCol = ['item' => 'name', 'description' => 'desc', 'qty' => 'qty', 'unit_price' => 'price', 'discount' => 'disc', 'tax' => 'tax', 'amount' => 'amount'])
    @php($signatureId = $quotation->signatureImageId())
    @php($signatureUri = $signatureId === null ? null : $pageStore->dataUri(\App\Models\QuotationImage::query()->where('department_id', $quotation->department_id)->find($signatureId)))
    <title>Quotation {{ $quotation->quotation_number }}</title>
    <style>
        * { box-sizing: border-box; }
        body { font-family: "DejaVu Sans", sans-serif; font-size: 11px; color: #0f172a; margin: 0; }
        .page { padding: 26px 30px 40px; }
        header { border-bottom: 2px solid {{ $accent }}; padding-bottom: 12px; }
        .logo { max-height: 48px; max-width: 220px; margin-bottom: 6px; }
        .brand { font-size: 20px; font-weight: bold; color: {{ $accent }}; }
        .muted { color: #64748b; }
        .row { width: 100%; }
        .row td { vertical-align: top; }
        .right { text-align: right; }
        h1 { font-size: 18px; margin: 0; letter-spacing: 1px; color: {{ $accent }}; }
        .meta { margin-top: 14px; width: 100%; }
        .meta td { padding: 4px 0; vertical-align: top; }
        .label { color: #64748b; font-size: 9px; text-transform: uppercase; letter-spacing: 1px; }
        /* Quotation details beside the customer: right-aligned, each label next to its value. */
        table.details { width: 100%; border-collapse: collapse; }
        table.details td { padding: 3px 0; vertical-align: top; text-align: right; }
        table.details td.label { width: 42%; padding: 5px 12px 3px 0; white-space: nowrap; }
        table.details td.value { color: #0f172a; }
        .panel { background: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 6px; padding: 10px; }
        table.items { width: 100%; border-collapse: collapse; margin-top: 18px; }
        table.items th { background: {{ $accent }}; color: #ffffff; font-size: 9px; text-transform: uppercase; letter-spacing: .6px; padding: 7px 6px; text-align: left; }
        table.items td { border-bottom: 1px solid #e2e8f0; padding: 7px 6px; vertical-align: top; }
        table.items td.num, table.items th.num { text-align: right; }
        table.items tr.group-head td { background: #eff6ff; font-weight: bold; color: {{ $accent }}; border-bottom: 1px solid #bfdbfe; }
        table.items tr.group-sub td { background: #f8fafc; font-weight: bold; color: #334155; }
        table.items td.in-group { padding-left: 18px; }
        .spec { color: #64748b; font-size: 9px; margin-top: 2px; }
        .key-specs { color: #475569; font-size: 9px; margin-top: 2px; }
        table.items td.sub-line { padding-left: 24px; }
        .sub-number { color: #64748b; margin-right: 4px; }
        table.specs { width: 100%; border-collapse: collapse; margin-top: 4px; }
        table.specs td { border-bottom: 1px solid #e2e8f0; padding: 4px 6px; font-size: 9.5px; }
        table.specs td.spec-name { width: 45%; color: #475569; }
        table.specs tr.spec-head td { background: #f1f5f9; font-weight: bold; text-transform: uppercase; letter-spacing: .5px; color: #334155; font-size: 8.5px; }
        .spec-item { margin-top: 8px; page-break-inside: avoid; }
        table.compare td { width: auto; }
        table.compare td.spec-name { width: 28%; }
        table.compare tr.differs td { background: #fef3c7; }
        .datasheet-page { page-break-before: always; text-align: center; }
        .spec-title { font-weight: bold; color: {{ $accent }}; }
        .totals { width: 45%; margin-left: 55%; margin-top: 10px; border-collapse: collapse; }
        .totals td { padding: 4px 0; }
        .totals td.num { text-align: right; }
        .totals .grand td { border-top: 2px solid {{ $accent }}; padding-top: 7px; font-size: 13px; font-weight: bold; color: {{ $accent }}; }
        .section { margin-top: 16px; page-break-inside: avoid; }
        .section h2 { font-size: 10px; text-transform: uppercase; letter-spacing: 1px; color: #475569; margin: 0 0 4px; }
        .terms-grid { width: 100%; }
        .terms-grid td { width: 50%; vertical-align: top; padding-right: 12px; }
        footer { position: fixed; bottom: -18px; left: 0; right: 0; text-align: center; font-size: 8px; color: #94a3b8; }
        @if ($own !== null)
            @page { margin: {{ $own['margins']['top'] }}mm {{ $own['margins']['right'] }}mm {{ $own['margins']['bottom'] }}mm {{ $own['margins']['left'] }}mm; }
            .page { padding: 0; }
            img.design { position: absolute; z-index: -1; top: -{{ $own['margins']['top'] }}mm; left: -{{ $own['margins']['left'] }}mm; width: 210mm; height: 297mm; }
            img.design-rest { position: fixed; z-index: -2; top: -{{ $own['margins']['top'] }}mm; left: -{{ $own['margins']['left'] }}mm; width: 210mm; height: 297mm; }
            .design-append { page-break-before: always; position: relative; height: 1px; }
            footer { bottom: -{{ max(4, $own['margins']['bottom'] - 6) }}mm; }
        @endif
        .nowrap { white-space: nowrap; }
        table.items tr.gst-total td { font-weight: bold; background: #f1f5f9; border-top: 1px solid #cbd5e1; }
        /* Picture beside the name in its own cell: a float here makes dompdf push the other cells' second lines below it. */
        img.thumb { max-width: 48px; max-height: 48px; border: 1px solid #e2e8f0; }
        table.items table.thumb-wrap { width: 100%; border-collapse: collapse; }
        table.items table.thumb-wrap td { border: 0; padding: 0; vertical-align: top; }
        table.items table.thumb-wrap td.thumb-cell { width: 56px; }
        img.group-thumb { max-width: 22px; max-height: 22px; margin-right: 6px; vertical-align: middle; }
        img.signature { max-width: 160px; max-height: 60px; display: block; margin: 0 0 4px auto; }
        .signatures { width: 100%; margin-top: 40px; border-collapse: collapse; page-break-inside: avoid; }
        .signatures td { width: 46%; border-top: 1px solid #94a3b8; padding-top: 4px; font-size: 9px; color: #475569; vertical-align: top; }
        .signatures td.gap { width: 8%; border-top: 0; }
    </style>
</head>
<body>
@if ($own !== null)
    @php($restUri = $designUri($designPages['rest']))
    @php($firstUri = $designUri($designPages['first']))
    {{-- Drawn first so everything else prints on top. Page 1's own picture covers the repeated one. --}}
    @if ($restUri)<img class="design-rest" src="{{ $restUri }}" alt="">@endif
    @if ($firstUri)<img class="design" src="{{ $firstUri }}" alt="">@endif
@endif
<div class="page">
    @foreach ($layout['sections'] as $section)
        @php($sectionOn = $section['enabled'])
        @switch($section['key'])
            @case('header')
    <header>
        <table class="row">
            <tr>
                <td style="width: 65%;">
                    @if ($sectionOn && $showCompany)
                    @php($ownLogo = $quotation->logoImageId())
                    @php($logoUri = ($ownLogo ? app(\App\Actions\SalesExecutive\QuotationImageStore::class)->dataUri(\App\Models\QuotationImage::query()->where('department_id', $quotation->department_id)->find($ownLogo)) : null)
                        ?? app(\App\Actions\SalesExecutive\CompanyProfile::class)->logoDataUri($quotation->department))
                    @if ($logoUri)<img class="logo" src="{{ $logoUri }}" alt="">@endif
                    <div class="brand">{{ $hand->text('company.name', $from['company_name']) }}</div>
                    @if ($from['company_address'] !== '')
                        <div class="muted">{{ $hand->text('company.address', $from['company_address']) }}</div>
                    @endif
                    @if ($from['company_gst'] !== '')
                        <div class="muted">GSTIN: {{ $from['company_gst'] }}</div>
                    @endif
                    @if ($company['email'] !== '' || $company['phone'] !== '')
                        <div class="muted">
                            {{ $company['email'] }}@if ($company['email'] !== '' && $company['phone'] !== '') &nbsp;|&nbsp; @endif{{ $company['phone'] }}
                        </div>
                    @endif
                    <div class="muted">{{ $department?->name }}@if ($department?->code) ({{ $department->code }})@endif</div>
                    @endif
                </td>
                <td class="right" style="width: 35%;">
                    <h1>{{ $hand->text('heading', $layout['heading']) }}</h1>
                    <div>{{ $quotation->quotation_number }}</div>
                    <div class="muted">{{ \App\Models\Quotation::label($quotation->status) }}</div>
                    <div class="muted">{{ $quotation->currency ?: 'USD' }}</div>
                </td>
            </tr>
        </table>
    </header>

            @break
            @case('customer')
    <table class="meta">
        <tr>
            <td width="50%">
                @php($customerDetails = $quotation->customerDetails())
                @if ($sectionOn)
                <div class="panel">
                    <div class="label">Prepared for</div>
                    <div><strong>{{ $hand->text('cust.name', $customerDetails['name'] ?? '—') }}</strong></div>
                    @if ($customerDetails['company'])
                        <div>{{ $hand->text('cust.company', $customerDetails['company']) }}</div>
                    @endif
                    @if ($customerDetails['contact_person'])
                        <div>{{ $hand->text('cust.contact', 'Contact: '.$customerDetails['contact_person']) }}</div>
                    @endif
                    @if ($customerDetails['email'])
                        <div>{{ $hand->text('cust.email', $customerDetails['email']) }}</div>
                    @endif
                    @if ($customerDetails['phone'])
                        <div>{{ $hand->text('cust.phone', $customerDetails['phone']) }}</div>
                    @endif
                    @if ($customerDetails['billing_address'])
                        <div class="muted">{{ $hand->text('cust.address', $customerDetails['billing_address']) }}</div>
                    @endif
                    @php($locality = array_filter([$customerDetails['city'] ?? null, $customerDetails['state'] ?? null, $customerDetails['postal_code'] ?? null, $customerDetails['country'] ?? null]))
                    @if ($locality !== [])
                        <div class="muted">{{ $hand->text('cust.locality', implode(', ', $locality)) }}</div>
                    @endif
                    @if ($customerDetails['tax_number'])
                        <div class="muted">{{ $hand->text('cust.tax', 'Tax/GST: '.$customerDetails['tax_number']) }}</div>
                    @endif
                </div>
                @endif
            </td>
            <td width="50%" class="right" style="padding-left: 18px;">
                <table class="details">
                    <tr><td class="label">Quotation title</td><td class="value">{{ $hand->text('meta.title', $quotation->title ?: '—') }}</td></tr>
                    <tr><td class="label">Issue date</td><td class="value">{{ $hand->text('meta.issue', $quotation->issue_date?->format('M d, Y')) }}</td></tr>
                    @php($validityDays = $quotation->validityDays())
                    @if ($hand->has('meta.valid'))
                        <tr><td class="label">Valid until</td><td class="value">{{ $hand->text('meta.valid', null) }}</td></tr>
                    @else
                        <tr><td class="label">Valid until</td><td class="value">{{ $quotation->valid_until?->format('M d, Y') ?? '—' }}@if ($validityDays !== null) ({{ $validityDays }} {{ $validityDays === 1 ? 'day' : 'days' }})@endif</td></tr>
                    @endif
                    @if ($hand->has('meta.exec'))
                        <tr><td class="label">Sales executive</td><td class="value">{{ $hand->text('meta.exec', null) }}</td></tr>
                    @else
                        <tr><td class="label">Sales executive</td><td class="value">{{ $from['name'] !== '' ? $from['name'] : '—' }}@if ($from['designation'] !== '')<div class="muted">{{ $from['designation'] }}</div>@endif</td></tr>
                    @endif
                    @if ($from['phone'] !== '' || $from['email'] !== '')
                        <tr><td class="label">Contact</td><td class="value">{{ $hand->text('meta.contact', collect([$from['phone'], $from['email']])->filter()->implode(' · ')) }}</td></tr>
                    @endif
                </table>
            </td>
        </tr>
    </table>

            @break
            @case('items')
    <table class="items">
        <thead>
        <tr>
            @foreach ($columns as $column)
                @switch($column)
                    @case('item')<th>Product / service</th>@break
                    @case('description')<th>Description</th>@break
                    @case('qty')<th class="num">Qty</th>@break
                    @case('unit_price')<th class="num">Unit price</th>@break
                    @case('discount')<th class="num">Disc.</th>@break
                    @case('tax')
                        @if ($gstIntra)<th class="num">CGST</th><th class="num">SGST</th>@elseif ($gstSplit)<th class="num">IGST</th>@else<th class="num">{{ $quotation->gstHeading() }}</th>@endif
                        @break
                    @case('amount')<th class="num">Line total</th>@break
                @endswitch
            @endforeach
        </tr>
        </thead>
        <tbody>
        @php($groupNames = $quotation->groups->pluck('name', 'id'))
        @php($groupSubtotals = $quotation->groupSubtotals())
        @php($lines = collect(array_column($arranged['rows'], 'item')))
        {{-- Pictures are embedded as data URIs read from the private disk; none when hidden. --}}
        @php($imageStore = app(\App\Actions\SalesExecutive\QuotationImageStore::class))
        @php($groupImages = $quotation->hide_images ? collect() : $quotation->groups->mapWithKeys(fn ($group) => [$group->id => $imageStore->dataUri($group->image)]))
        @foreach ($lines as $lineIndex => $item)
            @php($row = $arranged['rows'][$lineIndex])
            @if ($item->group_id !== null && ($lineIndex === 0 || $lines[$lineIndex - 1]->group_id !== $item->group_id))
                <tr class="group-head"><td colspan="{{ $colspan }}">@if ($groupImages[$item->group_id] ?? null)<img class="group-thumb" src="{{ $groupImages[$item->group_id] }}" alt="">@endif{{ $hand->text('r'.$lineIndex.'.group', $groupNames[$item->group_id] ?? 'Group') }}</td></tr>
            @endif
            @php($rowKey = 'r'.$lineIndex)
            @if (! $hand->hidden($rowKey))
            <tr>
                @php($itemImage = $quotation->hide_images || $item->hide_image ? null : $imageStore->dataUri($item->image))
                @foreach ($columns as $column)
                    @switch($column)
                        @case('item')
                            <td @class(['in-group' => $item->group_id !== null, 'sub-line' => $row['sub'] !== null])>
                                @if ($itemImage)
                                    <table class="thumb-wrap"><tr><td class="thumb-cell"><img class="thumb" src="{{ $itemImage }}" alt=""></td><td>
                                @endif
                                @if ($row['sub'] !== null)<span class="sub-number">{{ $row['sub'] }}</span>@endif
                                <strong>{{ $hand->text($rowKey.'.name', $item->name) }}</strong>
                                @if ($item->sku)
                                    <span class="muted">({{ $item->sku }})</span>
                                @endif
                                @if ($item->description && ! $descriptionColumn)
                                    <div class="spec">{{ $hand->text($rowKey.'.desc', $item->description) }}</div>
                                @endif
                                @if ($item->specifications)
                                    <div class="spec">{{ $item->specifications }}</div>
                                @endif
                                @php($keySpecs = $row['sub'] === null && $options['key_specs'] ? \App\Models\Quotation::keySpecsText($item->spec_rows) : '')
                                @if ($keySpecs !== '')
                                    <div class="key-specs">{{ $keySpecs }}</div>
                                @endif
                                @if ($options['included'] && $row['included'] !== [])
                                    <div class="key-specs"><strong>Included:</strong> {{ collect($row['included'])->map(fn ($sub) => $sub->name.' ('.$sub->quantity.($sub->unit ? ' '.$sub->unit : '').')')->implode(', ') }}</div>
                                @endif
                                @if ($itemImage)
                                    </td></tr></table>
                                @endif
                            </td>
                            @break
                        @case('description')<td class="spec">{{ $hand->text($rowKey.'.desc', $item->description) }}</td>@break
                        @case('qty')<td class="num nowrap">{{ $hand->text($rowKey.'.qty', trim($item->quantity.' '.$item->unit)) }}</td>@break
                        @case('unit_price')<td class="num nowrap">{{ $hand->text($rowKey.'.price', number_format((float) $item->unit_price, 2)) }}</td>@break
                        @case('discount')<td class="num nowrap">{{ $hand->text($rowKey.'.disc', number_format((float) $item->discount_percent, 2).'%') }}</td>@break
                        @case('tax')
                            @if ($gstSplit)
                                @php($lineSplit = \App\Models\Quotation::splitTax((float) $item->line_tax))
                                @if ($gstIntra)
                                    <td class="num nowrap">{{ $hand->text($rowKey.'.cgst', number_format((float) $item->tax_rate / 2, 2).'%') }}<div class="muted">{{ number_format($lineSplit[0], 2) }}</div></td>
                                    <td class="num nowrap">{{ $hand->text($rowKey.'.sgst', number_format((float) $item->tax_rate / 2, 2).'%') }}<div class="muted">{{ number_format($lineSplit[1], 2) }}</div></td>
                                @else
                                    <td class="num nowrap">{{ $hand->text($rowKey.'.tax', number_format((float) $item->tax_rate, 2).'%') }}<div class="muted">{{ number_format((float) $item->line_tax, 2) }}</div></td>
                                @endif
                            @else
                                <td class="num nowrap">{{ $hand->text($rowKey.'.tax', $quotation->gstRateText((float) $item->tax_rate)) }}</td>
                            @endif
                            @break
                        @case('amount')<td class="num nowrap">{{ $hand->text($rowKey.'.amount', number_format((float) $item->line_total, 2)) }}</td>@break
                    @endswitch
                @endforeach
            </tr>
            @endif
            {{-- Rows typed in by hand after this one. --}}
            @for ($added = 1; $added <= $hand->added($rowKey); $added++)
                <tr>
                    @foreach ($columns as $column)
                        <td @class(['num' => ! in_array($column, ['item', 'description'], true)])>{{ $hand->text('a.'.$rowKey.'.'.$added.'.'.$handCol[$column], '') }}</td>
                        @if ($column === 'tax' && $gstIntra)<td class="num"></td>@endif
                    @endforeach
                </tr>
            @endfor
            @if ($row['sub'] === null && $options['spec_placement'] === 'under_item')
                @php($underSpecs = collect($arranged['specs'])->first(fn ($entry) => $entry['main']->id === $item->id))
                @if ($underSpecs)
                    <tr><td colspan="{{ $colspan }}" class="sub-line">@include('pdf.partials.quotation-spec-table', ['specRows' => $underSpecs['rows']])</td></tr>
                @endif
            @endif
            @if ($item->group_id !== null && ($lineIndex === $lines->count() - 1 || $lines[$lineIndex + 1]->group_id !== $item->group_id))
                <tr class="group-sub">
                    <td colspan="{{ $colspan - 1 }}">{{ $groupNames[$item->group_id] ?? 'Group' }} subtotal</td>
                    <td class="num nowrap">{{ $hand->text('r'.$lineIndex.'.groupsub', number_format($groupSubtotals[$item->group_id] ?? 0, 2)) }}</td>
                </tr>
            @endif
        @endforeach
        </tbody>
    </table>
    @if ($options['unchosen_extras'] && $arranged['unchosen'] !== [])
        <div class="section">
            <h2>Optional extras (not included in the total)</h2>
            <table class="items" style="margin-top:4px">
                <tbody>
                @foreach ($arranged['unchosen'] as $entry)
                    @foreach ($entry['extras'] as $extra)
                        <tr>
                            <td><strong>{{ $extra->name }}</strong><div class="spec">For item {{ $entry['number'] }}, {{ $entry['main']->name }}</div></td>
                            <td class="num nowrap">{{ $extra->quantity }} {{ $extra->unit }}</td>
                            <td class="num nowrap">{{ number_format((float) $extra->unit_price, 2) }}</td>
                            <td class="num">+ {{ number_format((float) $extra->tax_rate, 2) }}% tax</td>
                        </tr>
                    @endforeach
                @endforeach
                </tbody>
            </table>
        </div>
    @endif
    @if (! $totalsOn)
        @include('pdf.partials.quotation-specs')
    @endif

            @break
            @case('totals')
                @if ($sectionOn)
    <table class="totals">
        <tr><td>Subtotal</td><td class="num">{{ $hand->text('t.subtotal', number_format((float) $quotation->subtotal, 2)) }}</td></tr>
        <tr><td>Item discounts</td><td class="num">{{ $hand->text('t.discount', '-'.number_format((float) $quotation->discount_total, 2)) }}</td></tr>
        @if ((float) $quotation->additional_charges_total > 0)
            <tr><td>Additional charges</td><td class="num">{{ $hand->text('t.charges', number_format((float) $quotation->additional_charges_total, 2)) }}</td></tr>
        @endif
        @if ((float) $quotation->additional_tax_total > 0)
            <tr><td>Additional charges tax</td><td class="num">{{ $hand->text('t.chargetax', number_format((float) $quotation->additional_tax_total, 2)) }}</td></tr>
        @endif
        @forelse ($quotation->gstLines() as $gst)
            <tr><td>{{ $gst['label'] }}</td><td class="num">{{ $hand->text($gst['key'], number_format($gst['amount'], 2)) }}</td></tr>
        @empty
            <tr><td>Tax</td><td class="num">{{ $hand->text('t.tax', number_format((float) $quotation->tax_total, 2)) }}</td></tr>
        @endforelse
        <tr class="grand"><td>Grand total</td><td class="num">{{ $hand->text('t.grand', number_format((float) $quotation->total, 2)) }}</td></tr>
    </table>

    @php($gstSummary = $quotation->gstSummary())
    @if ($gstSummary !== [])
        <div class="section gst-summary">
            <h2>GST summary</h2>
            <table class="items" style="margin-top:4px">
                <thead>
                <tr>
                    <th>GST rate</th>
                    <th class="num">Taxable value</th>
                    @if ($gstIntra)<th class="num">CGST</th><th class="num">SGST</th>@else<th class="num">IGST</th>@endif
                    <th class="num">Total tax</th>
                </tr>
                </thead>
                <tbody>
                @foreach ($gstSummary as $gstRow)
                    <tr>
                        <td class="nowrap">{{ number_format($gstRow['rate'], 2) }}%@if ($gstIntra) <span class="muted">({{ number_format($gstRow['rate'] / 2, 2) }}% + {{ number_format($gstRow['rate'] / 2, 2) }}%)</span>@endif</td>
                        <td class="num nowrap">{{ number_format($gstRow['taxable'], 2) }}</td>
                        @if ($gstIntra)
                            <td class="num nowrap">{{ number_format($gstRow['cgst'], 2) }}</td>
                            <td class="num nowrap">{{ number_format($gstRow['sgst'], 2) }}</td>
                        @else
                            <td class="num nowrap">{{ number_format($gstRow['tax'], 2) }}</td>
                        @endif
                        <td class="num nowrap">{{ number_format($gstRow['tax'], 2) }}</td>
                    </tr>
                @endforeach
                <tr class="gst-total">
                    <td>Total</td>
                    <td class="num nowrap">{{ number_format(array_sum(array_column($gstSummary, 'taxable')), 2) }}</td>
                    @if ($gstIntra)
                        <td class="num nowrap">{{ number_format(array_sum(array_column($gstSummary, 'cgst')), 2) }}</td>
                        <td class="num nowrap">{{ number_format(array_sum(array_column($gstSummary, 'sgst')), 2) }}</td>
                    @else
                        <td class="num nowrap">{{ number_format(array_sum(array_column($gstSummary, 'tax')), 2) }}</td>
                    @endif
                    <td class="num nowrap">{{ number_format(array_sum(array_column($gstSummary, 'tax')), 2) }}</td>
                </tr>
                </tbody>
            </table>
        </div>
    @endif

    @if ($quotation->additionalCharges->isNotEmpty())
        <div class="section">
            <h2>Additional charges</h2>
            <table class="items">
                <thead>
                <tr>
                    <th>Charge</th>
                    <th class="num">Amount</th>
                    <th class="num">Tax</th>
                    <th class="num">Total</th>
                </tr>
                </thead>
                <tbody>
                @foreach ($quotation->additionalCharges->values() as $chargeIndex => $charge)
                    <tr>
                        <td>
                            {{ $hand->text('c'.$chargeIndex.'.name', $charge->name) }}
                            @if ($charge->description)
                                <div class="spec">{{ $charge->description }}</div>
                            @endif
                        </td>
                        <td class="num">{{ $hand->text('c'.$chargeIndex.'.amount', number_format((float) $charge->amount, 2)) }}</td>
                        <td class="num">{{ $hand->text('c'.$chargeIndex.'.tax', number_format((float) $charge->tax_rate, 2).'%') }}</td>
                        <td class="num">{{ $hand->text('c'.$chargeIndex.'.total', number_format((float) $charge->amount + (float) $charge->line_tax, 2)) }}</td>
                    </tr>
                @endforeach
                </tbody>
            </table>
        </div>
    @endif
    @include('pdf.partials.quotation-specs')

                @endif
            @break
            @case('terms')
                @if ($sectionOn)
    @php($hasTerms = $quotation->payment_terms || $quotation->delivery_terms || $quotation->warranty_terms || $quotation->terms || $quotation->notes || $validityDays !== null)
    @if ($hasTerms)
        <div class="section">
            <table class="terms-grid">
                <tr>
                    <td>
                        @if ($quotation->payment_terms)
                            <h2>Payment terms</h2>
                            <div>{{ $hand->text('terms.payment', $quotation->payment_terms) }}</div>
                        @endif
                        @if ($quotation->delivery_terms)
                            <h2 style="margin-top:10px">Delivery terms</h2>
                            <div>{{ $hand->text('terms.delivery', $quotation->delivery_terms) }}</div>
                        @endif
                        @if ($validityDays !== null)
                            <h2 style="margin-top:10px">Validity</h2>
                            <div>{{ $hand->text('terms.validity', $validityDays.' '.($validityDays === 1 ? 'day' : 'days').' from the issue date (until '.$quotation->valid_until?->format('M d, Y').')') }}</div>
                        @endif
                    </td>
                    <td>
                        @if ($quotation->warranty_terms)
                            <h2>Warranty terms</h2>
                            <div>{{ $hand->text('terms.warranty', $quotation->warranty_terms) }}</div>
                        @endif
                        @if ($quotation->terms)
                            <h2 style="margin-top:10px">Terms &amp; conditions</h2>
                            <div>{{ $hand->text('terms.other', $quotation->terms) }}</div>
                        @endif
                    </td>
                </tr>
            </table>
            @if ($quotation->notes)
                <h2 style="margin-top:10px">Notes</h2>
                <div>{{ $hand->text('terms.notes', $quotation->notes) }}</div>
            @endif
        </div>
    @endif

                @endif
            @break
            @case('signature')
                @if ($sectionOn)
    <table class="signatures">
        <tr>
            <td>{{ $hand->text('sig.customer', 'Customer acceptance: name, signature and date') }}</td>
            <td class="gap"></td>
            <td class="right">
                @if ($signatureUri)
                    <img class="signature" src="{{ $signatureUri }}" alt="">
                @endif
                <div>{{ $hand->text('sig.company', 'For '.$from['company_name'].', authorised signatory') }}</div>
                @if ($from['name'] !== '')
                    <div>{{ $hand->text('sig.name', $from['name'].($from['designation'] !== '' ? ', '.$from['designation'] : '')) }}</div>
                @endif
            </td>
        </tr>
    </table>

                @endif
            @break
        @endswitch
    @endforeach

    <footer>
        {{ $from['company_name'] }} &nbsp;|&nbsp; Generated {{ $generatedAt->toDateTimeString() }} &nbsp;|&nbsp; {{ $quotation->quotation_number }}
    </footer>

    @foreach ($designPages['append'] as $appendId)
        {{-- A page of its own on white paper: flattened, so dompdf embeds it quickly. --}}
        @php($appendUri = $appendId === null ? null : $pageStore->dataUri($designImages->get($appendId), opaque: true))
        @if ($appendUri)
            <div class="design-append"><img class="design" src="{{ $appendUri }}" alt=""></div>
        @endif
    @endforeach

    {{-- Datasheet pages (A14) and then the annexure, after the design's added pages: only lines ticked "add datasheet", pictures of this department. --}}
    @php($datasheetIds = $quotation->items->where('attach_datasheet', true)->flatMap(fn ($line) => $line->datasheet ?? [])->unique()->values()->concat($quotation->annexure ?? []))
    @php($datasheetImages = $datasheetIds->isEmpty() ? collect() : \App\Models\QuotationImage::query()->where('department_id', $quotation->department_id)->whereIn('id', $datasheetIds)->get()->keyBy('id'))
    {{-- Sized in mm to fit the printable area: dompdf would push an oversized picture on and leave a blank page. --}}
    @php($sheetBox = $own === null ? [165, 230] : [max(40, 210 - $own['margins']['left'] - $own['margins']['right'] - 2), max(60, 297 - $own['margins']['top'] - $own['margins']['bottom'] - 14)])
    @foreach ($datasheetIds as $datasheetId)
        @php($datasheetImage = $datasheetImages->get($datasheetId))
        @php($datasheetUri = $pageStore->dataUri($datasheetImage, opaque: true))
        @if ($datasheetUri && $datasheetImage)
            @php($sheetScale = min($sheetBox[0] / max(1, $datasheetImage->width), $sheetBox[1] / max(1, $datasheetImage->height)))
            <div class="datasheet-page"><img src="{{ $datasheetUri }}" alt="" style="width: {{ round($datasheetImage->width * $sheetScale, 1) }}mm; height: {{ round($datasheetImage->height * $sheetScale, 1) }}mm;"></div>
        @endif
    @endforeach
</div>
</body>
</html>
