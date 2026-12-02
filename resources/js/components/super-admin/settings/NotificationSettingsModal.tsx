import { useForm } from '@inertiajs/react';
import { toast } from 'sonner';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { SettingsModal } from './SettingsModal';

export type NotificationPrefs = {
    security_alerts: boolean;
    admin_activity: boolean;
};

type NotificationForm = {
    notifications: {
        security_alerts: boolean;
        admin_activity: boolean;
    };
};

/**
 * Edit Notification Settings small modal. Only supported, real preferences shown.
 */
export function NotificationSettingsModal({
    open,
    onOpenChange,
    prefs,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    prefs: NotificationPrefs;
}) {
    const form = useForm<NotificationForm>({
        notifications: {
            security_alerts: prefs.security_alerts,
            admin_activity: prefs.admin_activity,
        },
    });

    const submit = () => {
        form.post('/super-admin/settings/notifications', {
            preserveScroll: true,
            onSuccess: () => {
                toast.success('Notification preferences saved.');
                onOpenChange(false);
            },
        });
    };

    return (
        <SettingsModal
            open={open}
            onOpenChange={onOpenChange}
            title="Edit Notification Settings"
            description="Choose which real notifications you receive."
            processing={form.processing}
            onSave={submit}
            saveLabel="Save"
            onCancel={() =>
                form.setData('notifications', {
                    security_alerts: prefs.security_alerts,
                    admin_activity: prefs.admin_activity,
                })
            }
        >
            <div className="flex flex-col gap-4">
                <Pref
                    id="notifications.security_alerts"
                    label="Security alerts"
                    description="Email you when your password changes or security policy changes."
                    checked={form.data.notifications.security_alerts}
                    onCheckedChange={(v) =>
                        form.setData(
                            'notifications.security_alerts',
                            v === true,
                        )
                    }
                />
                <Pref
                    id="notifications.admin_activity"
                    label="Admin activity notifications"
                    description="Email other Super Admins when platform settings or security change."
                    checked={form.data.notifications.admin_activity}
                    onCheckedChange={(v) =>
                        form.setData('notifications.admin_activity', v === true)
                    }
                />
            </div>
        </SettingsModal>
    );
}

function Pref({
    id,
    label,
    description,
    checked,
    onCheckedChange,
}: {
    id: string;
    label: string;
    description: string;
    checked: boolean;
    onCheckedChange: (checked: boolean | 'indeterminate') => void;
}) {
    return (
        <div className="flex items-start gap-3 rounded-xl border border-slate-200 p-3">
            <Checkbox
                id={id}
                checked={checked}
                onCheckedChange={onCheckedChange}
                className="mt-0.5 size-4 border-slate-300 data-[state=checked]:border-blue-600 data-[state=checked]:bg-blue-600 data-[state=checked]:text-white"
            />
            <div>
                <Label
                    htmlFor={id}
                    className="text-sm font-semibold text-slate-800"
                >
                    {label}
                </Label>
                <p className="text-xs text-slate-500">{description}</p>
            </div>
        </div>
    );
}
