{!! $heading !!}

@if ($body !== '')
{!! $body !!}

@endif
Quotation: {!! $number !!}
@if ($customer)
Customer: {!! $customer !!}
@endif
Total: {!! $total !!}
@if ($validUntil)
Valid until: {!! $validUntil !!}
@endif
@if ($actionUrl)

{!! $actionLabel ?? 'Open the quotation' !!}: {!! $actionUrl !!}
@endif
@if ($attachedPdf)

The quotation is attached as a PDF.
@endif

{!! $company['name'] !!}
