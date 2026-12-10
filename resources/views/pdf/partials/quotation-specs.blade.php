{{-- Technical specifications: one table per item (add item.md 5.3). Same rules as the React document. --}}
@if (($layout['options']['spec_placement'] ?? 'section') === 'section' && $arranged['specs'] !== [])
    <div class="section">
        <h2>Technical specifications</h2>
        @foreach ($arranged['specs'] as $entry)
            <div class="spec-item">
                <div class="spec-title">Item {{ $entry['number'] }} – {{ $entry['main']->name }}@if ($entry['main']->sku) ({{ $entry['main']->sku }})@endif</div>
                @include('pdf.partials.quotation-spec-table', ['specRows' => $entry['rows']])
            </div>
        @endforeach
    </div>
@endif
{{-- Comparison table (A12): items of one category side by side; differing rows are marked. --}}
@foreach ($quotation->comparisons() as $comparison)
    <div class="section">
        <h2>Comparison – {{ $comparison['category'] }}</h2>
        <table class="specs compare">
            <tr class="spec-head">
                <td class="spec-name">Parameter</td>
                @foreach ($comparison['lines'] as $line)
                    <td>{{ $line->name }}@if ($line->sku) ({{ $line->sku }})@endif</td>
                @endforeach
            </tr>
            @foreach ($comparison['rows'] as $compareRow)
                <tr @if ($compareRow['differs']) class="differs" @endif>
                    <td class="spec-name">{{ $compareRow['name'] }}</td>
                    @foreach ($compareRow['values'] as $compareValue)
                        <td>{{ $compareValue ?? '—' }}</td>
                    @endforeach
                </tr>
            @endforeach
        </table>
    </div>
@endforeach
