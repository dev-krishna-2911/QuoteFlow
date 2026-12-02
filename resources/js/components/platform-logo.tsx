import { usePage } from '@inertiajs/react';
import { useState } from 'react';
import QuoteFlowLogo from '@/components/quote-flow-logo';
import { cn } from '@/lib/utils';

/**
 * Global platform logo sourced from shared Inertia props. Falls back to the
 * built-in QuoteFlow mark when no logo is configured or the file cannot load.
 */
export default function PlatformLogo({ className }: { className?: string }) {
    const { name, logoUrl } = usePage().props as {
        name?: string;
        logoUrl?: string | null;
    };
    const [failed, setFailed] = useState(false);

    if (logoUrl && !failed) {
        return (
            <img
                src={logoUrl}
                alt={name || 'Platform logo'}
                className={cn('shrink-0 object-contain', className)}
                onError={() => setFailed(true)}
            />
        );
    }

    return <QuoteFlowLogo className={cn('shrink-0', className)} />;
}
