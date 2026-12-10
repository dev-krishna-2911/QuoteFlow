import { Head } from '@inertiajs/react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

/**
 * Honest unavailable state for modules with no backend table/data.
 * Real route (not `href="#"`, not a placeholder button).
 */
export default function Unavailable({
    title = 'Not available',
    message,
}: {
    title?: string;
    message?: string;
}) {
    return (
        <>
            <Head title={title} />
            <div className="flex flex-col gap-6">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                        {title}
                    </h1>
                </div>
                <Card className="rounded-2xl border-slate-200 shadow-sm">
                    <CardHeader>
                        <CardTitle className="text-base text-slate-900">
                            Unavailable
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="text-sm text-slate-500">
                        {message ??
                            'This module is not available in the current application. No matching database table or backend is configured, and no data is fabricated.'}
                    </CardContent>
                </Card>
            </div>
        </>
    );
}
