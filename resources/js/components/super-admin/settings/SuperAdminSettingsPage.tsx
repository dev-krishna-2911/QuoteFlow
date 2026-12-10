import { Head } from '@inertiajs/react';
import { ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { SettingsNavigation, type SettingsSection } from './SettingsNavigation';
import {
    GeneralSettingsPanel,
    type CurrencyOption,
    type GeneralSettings,
} from './GeneralSettingsPanel';
import {
    SecuritySettingsPanel,
    type SecuritySettings,
} from './SecuritySettingsPanel';
import { NotificationSettingsPanel } from './NotificationSettingsPanel';
import type { NotificationPrefs } from './NotificationSettingsModal';

export type PlatformSettings = GeneralSettings & {
    appUrl?: string | null;
    environment?: string | null;
    databaseConnection?: string | null;
    sessionDriver?: string | null;
    cacheStore?: string | null;
    queueConnection?: string | null;
};

const PAGE_DESCRIPTION =
    'Manage platform-wide configurations, security policies, quotation defaults, notifications, and integrations.';

/**
 * Super Admin Platform Settings page. Two-column layout inside the shared
 * Super Admin layout; settings actions open small modals.
 */
export function SuperAdminSettingsPage({
    settings,
    security,
    notifications,
    timezones,
    currencies,
    canUpdateSettings,
    hasPersistentSettingsStore,
    // Read-only environment info
    appUrl,
    environment,
    databaseConnection,
    sessionDriver,
    cacheStore,
    queueConnection,
}: {
    settings: PlatformSettings;
    security: SecuritySettings;
    notifications: NotificationPrefs;
    timezones: string[];
    currencies: CurrencyOption[];
    canUpdateSettings: boolean;
    hasPersistentSettingsStore: boolean;
    appUrl?: string | null;
    environment?: string | null;
    databaseConnection?: string | null;
    sessionDriver?: string | null;
    cacheStore?: string | null;
    queueConnection?: string | null;
}) {
    const [section, setSection] = useState<SettingsSection>('general');

    const readOnlyRows = [
        { label: 'Application URL', value: appUrl ?? settings.appUrl ?? null },
        {
            label: 'Environment',
            value: environment ?? settings.environment ?? null,
        },
        {
            label: 'Database connection',
            value: databaseConnection ?? settings.databaseConnection ?? null,
        },
        {
            label: 'Session driver',
            value: sessionDriver ?? settings.sessionDriver ?? null,
        },
        {
            label: 'Cache store',
            value: cacheStore ?? settings.cacheStore ?? null,
        },
        {
            label: 'Queue connection',
            value: queueConnection ?? settings.queueConnection ?? null,
        },
        {
            label: 'Settings store',
            value: hasPersistentSettingsStore ? 'database' : 'read-only',
        },
    ];

    return (
        <>
            <Head title="Platform Settings" />

            <div className="flex flex-col gap-6">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                            Platform Settings
                        </h1>
                        <p className="mt-1 text-sm text-slate-500">
                            {PAGE_DESCRIPTION}
                        </p>
                    </div>
                    <Badge
                        variant="outline"
                        className="w-fit shrink-0 border-blue-200 bg-blue-50 text-blue-700"
                    >
                        <ShieldCheck className="size-3.5" aria-hidden /> Super
                        Admin Only
                    </Badge>
                </div>

                <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
                    <SettingsNavigation
                        active={section}
                        onSelect={setSection}
                    />

                    <div className="min-w-0 flex-1">
                        {section === 'general' ? (
                            <GeneralSettingsPanel
                                settings={settings}
                                timezones={timezones}
                                currencies={currencies}
                                canUpdate={canUpdateSettings}
                            />
                        ) : null}

                        {section === 'security' ? (
                            <SecuritySettingsPanel
                                security={security}
                                canUpdate={canUpdateSettings}
                            />
                        ) : null}

                        {section === 'notifications' ? (
                            <NotificationSettingsPanel
                                prefs={notifications}
                                canUpdate={canUpdateSettings}
                            />
                        ) : null}
                    </div>
                </div>

                {/* Read-only environment info (never secrets) */}
                <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
                    <CardHeader>
                        <CardTitle className="text-base text-slate-900">
                            Environment (read-only)
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="grid gap-2 text-sm sm:grid-cols-2">
                        {readOnlyRows.map((row) => (
                            <div
                                key={row.label}
                                className="flex items-center justify-between gap-3 border-t border-slate-100 py-1"
                            >
                                <span className="text-slate-500">
                                    {row.label}
                                </span>
                                <span className="truncate font-medium text-slate-800">
                                    {row.value ?? '—'}
                                </span>
                            </div>
                        ))}
                    </CardContent>
                </Card>
            </div>
        </>
    );
}
