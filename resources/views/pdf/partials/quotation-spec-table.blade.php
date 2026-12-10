{{-- A spec table: a shaded row starts each new section. --}}
<table class="specs">
    @php($currentSection = null)
    @foreach ($specRows as $spec)
        @if ($spec['section'] !== null && $spec['section'] !== '' && $spec['section'] !== $currentSection)
            @php($currentSection = $spec['section'])
            <tr class="spec-head"><td colspan="2">{{ $spec['section'] }}</td></tr>
        @endif
        <tr>
            <td class="spec-name">{{ $spec['name'] }}</td>
            <td>{{ $spec['value'] ?? '—' }}@if ($spec['unit'] && $spec['value']) {{ $spec['unit'] }}@endif</td>
        </tr>
    @endforeach
</table>
