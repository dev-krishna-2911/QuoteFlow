import { Bell, MailCheck, ShieldAlert, Users } from 'lucide-react';
import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
    NotificationSettingsModal,
    type NotificationPrefs,
} from './NotificationSettingsModal';

/**
 * Notification Settings section. Only supported, persisted preferences are shown.
 */
export function NotificationSettingsPanel({
    prefs,
    canUpdate,
}: {
    prefs: NotificationPrefs;
    canUpdate: boolean;
}) {
    const [open, setOpen] = useState(false);

    return (
        <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div className="flex items-center gap-2">
                    <Bell className="size-5 text-blue-600" aria-hidden />
                    <CardTitle className="text-base text-slate-900">
                        Notification Settings
                    </CardTitle>
                </div>
                {canUpdate ? (
                    <Button
                        type="button"
                        size="sm"
                        onClick={() => setOpen(true)}
                        className="h-9 bg-blue-600 text-white hover:bg-blue-700"
                    >
                        Edit Notification Settings
                    </Button>
                ) : null}
            </CardHeader>

            <CardContent className="space-y-3">
                <p className="text-sm text-slate-500">
                    Only notifications this application actually sends are
                    listed. No inert toggles.
                </p>

                <div className="flex items-center justify-between rounded-xl border border-slate-200 p-4">
                    <div className="flex items-start gap-3">
                        <ShieldAlert
                            className="mt-0.5 size-4 text-slate-400"
                            aria-hidden
                        />
                        <div>
                            <p className="text-sm font-semibold text-slate-900">
                                Security alerts
                            </p>
                            <p className="text-xs text-slate-500">
                                Email on password change &amp; security policy
                                change.
                            </p>
                        </div>
                    </div>
                    <Badge
                        variant="outline"
                        className={
                            prefs.security_alerts
                                ? 'border-green-200 bg-green-50 text-green-600'
                                : 'text-slate-500'
                        }
                    >
                        {prefs.security_alerts ? 'On' : 'Off'}
                    </Badge>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-slate-200 p-4">
                    <div className="flex items-start gap-3">
                        <Users
                            className="mt-0.5 size-4 text-slate-400"
                            aria-hidden
                        />
                        <div>
                            <p className="text-sm font-semibold text-slate-900">
                                Admin activity notifications
                            </p>
                            <p className="text-xs text-slate-500">
                                Email other Super Admins on platform changes.
                            </p>
                        </div>
                    </div>
                    <Badge
                        variant="outline"
                        className={
                            prefs.admin_activity
                                ? 'border-green-200 bg-green-50 text-green-600'
                                : 'text-slate-500'
                        }
                    >
                        {prefs.admin_activity ? 'On' : 'Off'}
                    </Badge>
                </div>

                <div className="flex items-center gap-2 text-xs text-slate-500">
                    <MailCheck className="size-3.5" aria-hidden />
                    Changes are recorded in the audit log.
                </div>
            </CardContent>

            <NotificationSettingsModal
                open={open}
                onOpenChange={setOpen}
                prefs={prefs}
            />
        </Card>
    );
}
