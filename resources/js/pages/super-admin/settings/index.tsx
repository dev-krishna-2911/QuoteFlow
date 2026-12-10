import { SuperAdminSettingsPage } from '@/components/super-admin/settings/SuperAdminSettingsPage';
import type { CurrencyOption } from '@/components/super-admin/settings/GeneralSettingsPanel';
import type { NotificationPrefs } from '@/components/super-admin/settings/NotificationSettingsModal';
import type { SecuritySettings } from '@/components/super-admin/settings/SecuritySettingsPanel';

type Props = {
    settings: Parameters<typeof SuperAdminSettingsPage>[0]['settings'];
    security: SecuritySettings;
    notifications: NotificationPrefs;
    timezones: string[];
    currencies: CurrencyOption[];
    hasPersistentSettingsStore: boolean;
    canUpdateSettings: boolean;
    appUrl?: string | null;
    environment?: string | null;
    databaseConnection?: string | null;
    sessionDriver?: string | null;
    cacheStore?: string | null;
    queueConnection?: string | null;
};

export default function SettingsIndex(props: Props) {
    return <SuperAdminSettingsPage {...props} />;
}
