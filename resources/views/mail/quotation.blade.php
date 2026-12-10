<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>{{ $heading }}</title>
</head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 0;">
    <tr>
        <td align="center">
            <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0;">
                <tr>
                    <td style="background:#0d1829;padding:18px 24px;color:#ffffff;font-size:16px;font-weight:bold;">
                        {{ $company['name'] }}
                    </td>
                </tr>
                <tr>
                    <td style="padding:24px;">
                        <h1 style="margin:0 0 16px;font-size:18px;line-height:1.4;color:#0f172a;">{{ $heading }}</h1>

                        @if ($body !== '')
                            {{-- Written by a person: escaped, line breaks kept, never HTML. --}}
                            <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#334155;">{!! nl2br(e($body)) !!}</p>
                        @endif

                        <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin:0 0 20px;font-size:13px;color:#334155;border-top:1px solid #e2e8f0;border-bottom:1px solid #e2e8f0;">
                            <tr>
                                <td style="padding:10px 0;">Quotation</td>
                                <td style="padding:10px 0;text-align:right;font-weight:bold;color:#0f172a;">{{ $number }}</td>
                            </tr>
                            @if ($customer)
                                <tr>
                                    <td style="padding:0 0 10px;">Customer</td>
                                    <td style="padding:0 0 10px;text-align:right;">{{ $customer }}</td>
                                </tr>
                            @endif
                            <tr>
                                <td style="padding:0 0 10px;">Total</td>
                                <td style="padding:0 0 10px;text-align:right;font-weight:bold;color:#0f172a;">{{ $total }}</td>
                            </tr>
                            @if ($validUntil)
                                <tr>
                                    <td style="padding:0 0 10px;">Valid until</td>
                                    <td style="padding:0 0 10px;text-align:right;">{{ $validUntil }}</td>
                                </tr>
                            @endif
                        </table>

                        @if ($actionUrl)
                            <p style="margin:0 0 20px;">
                                <a href="{{ $actionUrl }}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;padding:11px 18px;border-radius:8px;font-size:14px;font-weight:bold;">{{ $actionLabel ?? 'Open the quotation' }}</a>
                            </p>
                            <p style="margin:0 0 20px;font-size:12px;color:#64748b;word-break:break-all;">{{ $actionUrl }}</p>
                        @endif

                        @if ($attachedPdf)
                            <p style="margin:0;font-size:12px;color:#64748b;">The quotation is attached as a PDF.</p>
                        @endif
                    </td>
                </tr>
                <tr>
                    <td style="padding:16px 24px;background:#f8fafc;font-size:12px;color:#64748b;">
                        {{ $company['name'] }}@if ($company['phone']) · {{ $company['phone'] }}@endif @if ($company['email']) · {{ $company['email'] }}@endif
                    </td>
                </tr>
            </table>
        </td>
    </tr>
</table>
</body>
</html>
