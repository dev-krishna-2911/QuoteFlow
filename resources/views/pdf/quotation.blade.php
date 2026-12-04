<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <title>Quotation {{ $quotation->quotation_number }}</title>
    <style>
        * { box-sizing: border-box; }
        body { font-family: "DejaVu Sans", sans-serif; font-size: 11px; color: #0f172a; margin: 0; }
        .page { padding: 26px 30px 40px; }
        header { border-bottom: 2px solid #1d4ed8; padding-bottom: 12px; }
        .brand { font-size: 20px; font-weight: bold; color: #1e3a8a; }
        .muted { color: #64748b; }
        .row { width: 100%; }
        .row td { vertical-align: top; }
        .right { text-align: right; }
        h1 { font-size: 18px; margin: 0; letter-spacing: 1px; color: #1e3a8a; }
        .meta { margin-top: 14px; width: 100%; }
        .meta td { padding: 4px 0; vertical-align: top; }
        .label { color: #64748b; font-size: 9px; text-transform: uppercase; letter-spacing: 1px; }
        .panel { background: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 6px; padding: 10px; }
        table.items { width: 100%; border-collapse: collapse; margin-top: 18px; }
        table.items th { background: #1e3a8a; color: #ffffff; font-size: 9px; text-transform: uppercase; letter-spacing: .6px; padding: 7px 6px; text-align: left; }
        table.items td { border-bottom: 1px solid #e2e8f0; padding: 7px 6px; vertical-align: top; }
        table.items td.num, table.items th.num { text-align: right; }
        .spec { color: #64748b; font-size: 9px; margin-top: 2px; }
        .totals { width: 45%; margin-left: 55%; margin-top: 10px; border-collapse: collapse; }
        .totals td { padding: 4px 0; }
        .totals td.num { text-align: right; }
        .totals .grand td { border-top: 2px solid #1e3a8a; padding-top: 7px; font-size: 13px; font-weight: bold; color: #1d4ed8; }
        .section { margin-top: 16px; page-break-inside: avoid; }
        .section h2 { font-size: 10px; text-transform: uppercase; letter-spacing: 1px; color: #475569; margin: 0 0 4px; }
        .terms-grid { width: 100%; }
        .terms-grid td { width: 50%; vertical-align: top; padding-right: 12px; }
        footer { position: fixed; bottom: -18px; left: 0; right: 0; text-align: center; font-size: 8px; color: #94a3b8; }
        .nowrap { white-space: nowrap; }
    </style>
</head>
<body>
<div class="page">
    <header>
        <table class="row">
            <tr>
                <td>
                    <div class="brand">{{ $company['name'] }}</div>
                    @if ($company['address'] !== '')
                        <div class="muted">{{ $company['address'] }}</div>
                    @endif
                    @if ($company['email'] !== '' || $company['phone'] !== '')
                        <div class="muted">
                            {{ $company['email'] }}@if ($company['email'] !== '' && $company['phone'] !== '') &nbsp;|&nbsp; @endif{{ $company['phone'] }}
                        </div>
                    @endif
                    <div class="muted">{{ $department?->name }}@if ($department?->code) ({{ $department->code }})@endif</div>
                </td>
                <td class="right">
                    <h1>QUOTATION</h1>
                    <div>{{ $quotation->quotation_number }}</div>
                    <div class="muted">{{ \App\Models\Quotation::label($quotation->status) }}</div>
                    <div class="muted">{{ $quotation->currency ?: 'USD' }}</div>
                </td>
            </tr>
        </table>
    </header>

    <table class="meta">
        <tr>
            <td width="50%">
                @php($customerDetails = $quotation->customerDetails())
                <div class="panel">
                    <div class="label">Prepared for</div>
                    <div><strong>{{ $customerDetails['name'] }}</strong></div>
                    @if ($customerDetails['company'])
                        <div>{{ $customerDetails['company'] }}</div>
                    @endif
                    @if ($customerDetails['contact_person'])
                        <div>Contact: {{ $customerDetails['contact_person'] }}</div>
                    @endif
                    @if ($customerDetails['email'])
                        <div>{{ $customerDetails['email'] }}</div>
                    @endif
                    @if ($customerDetails['phone'])
                        <div>{{ $customerDetails['phone'] }}</div>
                    @endif
                    @if ($customerDetails['billing_address'])
                        <div class="muted">{{ $customerDetails['billing_address'] }}</div>
                    @endif
                    @if ($customerDetails['tax_number'])
                        <div class="muted">Tax/GST: {{ $customerDetails['tax_number'] }}</div>
                    @endif
                </div>
            </td>
            <td width="50%" class="right">
                <table class="meta" style="margin-top:0">
                    <tr><td class="label">Quotation title</td><td>{{ $quotation->title ?: '—' }}</td></tr>
                    <tr><td class="label">Issue date</td><td>{{ $quotation->issue_date?->toDateString() }}</td></tr>
                    <tr><td class="label">Valid until</td><td>{{ $quotation->valid_until?->toDateString() ?? '—' }}</td></tr>
                    <tr><td class="label">Sales executive</td><td>{{ $quotation->assignedExecutive?->name ?? '—' }}</td></tr>
                </table>
            </td>
        </tr>
    </table>

    <table class="items">
        <thead>
        <tr>
            <th>Product / service</th>
            <th class="num">Unit price</th>
            <th class="num">Qty</th>
            <th class="num">Disc.</th>
            <th class="num">Tax</th>
            <th class="num">Line total</th>
        </tr>
        </thead>
        <tbody>
        @foreach ($quotation->items as $item)
            <tr>
                <td>
                    <strong>{{ $item->name }}</strong>
                    @if ($item->sku)
                        <span class="muted">({{ $item->sku }})</span>
                    @endif
                    @if ($item->description)
                        <div class="spec">{{ $item->description }}</div>
                    @endif
                    @if ($item->specifications)
                        <div class="spec">{{ $item->specifications }}</div>
                    @endif
                </td>
                <td class="num nowrap">{{ number_format((float) $item->unit_price, 2) }}</td>
                <td class="num">{{ $item->quantity }} {{ $item->unit }}</td>
                <td class="num">{{ number_format((float) $item->discount_percent, 2) }}%</td>
                <td class="num">{{ number_format((float) $item->tax_rate, 2) }}%</td>
                <td class="num nowrap">{{ number_format((float) $item->line_total, 2) }}</td>
            </tr>
        @endforeach
        </tbody>
    </table>

    <table class="totals">
        <tr><td>Subtotal</td><td class="num">{{ number_format((float) $quotation->subtotal, 2) }}</td></tr>
        <tr><td>Item discounts</td><td class="num">-{{ number_format((float) $quotation->discount_total, 2) }}</td></tr>
        @if ((float) $quotation->additional_charges_total > 0)
            <tr><td>Additional charges</td><td class="num">{{ number_format((float) $quotation->additional_charges_total, 2) }}</td></tr>
        @endif
        @if ((float) $quotation->additional_tax_total > 0)
            <tr><td>Additional charges tax</td><td class="num">{{ number_format((float) $quotation->additional_tax_total, 2) }}</td></tr>
        @endif
        <tr><td>Tax</td><td class="num">{{ number_format((float) $quotation->tax_total, 2) }}</td></tr>
        <tr class="grand"><td>Grand total</td><td class="num">{{ number_format((float) $quotation->total, 2) }}</td></tr>
    </table>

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
                @foreach ($quotation->additionalCharges as $charge)
                    <tr>
                        <td>
                            {{ $charge->name }}
                            @if ($charge->description)
                                <div class="spec">{{ $charge->description }}</div>
                            @endif
                        </td>
                        <td class="num">{{ number_format((float) $charge->amount, 2) }}</td>
                        <td class="num">{{ number_format((float) $charge->tax_rate, 2) }}%</td>
                        <td class="num">{{ number_format((float) $charge->amount + (float) $charge->line_tax, 2) }}</td>
                    </tr>
                @endforeach
                </tbody>
            </table>
        </div>
    @endif

    @php($hasTerms = $quotation->payment_terms || $quotation->delivery_terms || $quotation->warranty_terms || $quotation->terms || $quotation->notes)
    @if ($hasTerms)
        <div class="section">
            <table class="terms-grid">
                <tr>
                    <td>
                        @if ($quotation->payment_terms)
                            <h2>Payment terms</h2>
                            <div>{!! nl2br(e($quotation->payment_terms)) !!}</div>
                        @endif
                        @if ($quotation->delivery_terms)
                            <h2 style="margin-top:10px">Delivery terms</h2>
                            <div>{!! nl2br(e($quotation->delivery_terms)) !!}</div>
                        @endif
                    </td>
                    <td>
                        @if ($quotation->warranty_terms)
                            <h2>Warranty terms</h2>
                            <div>{!! nl2br(e($quotation->warranty_terms)) !!}</div>
                        @endif
                        @if ($quotation->terms)
                            <h2 style="margin-top:10px">Terms &amp; conditions</h2>
                            <div>{!! nl2br(e($quotation->terms)) !!}</div>
                        @endif
                    </td>
                </tr>
            </table>
            @if ($quotation->notes)
                <h2 style="margin-top:10px">Notes</h2>
                <div>{!! nl2br(e($quotation->notes)) !!}</div>
            @endif
        </div>
    @endif

    <footer>
        {{ $company['name'] }} &nbsp;|&nbsp; Generated {{ $generatedAt->toDateTimeString() }} &nbsp;|&nbsp; {{ $quotation->quotation_number }}
    </footer>
</div>
</body>
</html>
