import { router } from '@inertiajs/react';
import { KeyRound, Lock, ShieldCheck, Timer, Users } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ChangePasswordModal } from './ChangePasswordModal';
import {
    PasswordPolicyModal,
    type PasswordPolicy,
} from './PasswordPolicyModal';
import { SettingsModal } from './SettingsModal';

export type SecuritySettings = {
    passwordRules: string | null;
    passwordPolicy: PasswordPolicy;
    canManagePasskeys: boolean;
    twoFactorEnabled: boolean;
    session: {
        driver: string;
        lifetime: number;
        secure: boolean;
        encrypt: boolean;
        sameSite: string;
        currentSessionCount: number;
        lifetimeEnvKey: string;
    };
};

/**
 * User & Security Settings section. Only supported, real controls are shown.
 */
export function SecuritySettingsPanel({
    security,
    canUpdate,
}: {
    security: SecuritySettings;
    canUpdate: boolean;
}) {
    const [changePasswordOpen, setChangePasswordOpen] = useState(false);
    const [passwordPolicyOpen, setPasswordPolicyOpen] = useState(false);
    const [sessionOpen, setSessionOpen] = useState(false);
    const [loggingOut, setLoggingOut] = useState(false);

    const forceLogoutOthers = () => {
        setLoggingOut(true);
        router.post(
            '/super-admin/settings/session/force-logout',
            {},
            {
                preserveScroll: true,
                onSuccess: () => toast.success('Other sessions logged out.'),
                onFinish: () => setLoggingOut(false),
            },
        );
    };

    const s = security.session;

    return (
        <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
            <CardHeader className="space-y-0">
                <div className="flex items-center gap-2">
                    <ShieldCheck className="size-5 text-blue-600" aria-hidden />
                    <CardTitle className="text-base text-slate-900">
                        User &amp; Security Settings
                    </CardTitle>
                </div>
                <p className="mt-1 text-sm text-slate-500">
                    Manage your password, policy and sessions. Uses your
                    existing authentication — no second auth system.
                </p>
            </CardHeader>

            <CardContent className="space-y-3">
                {/* Change Password */}
                <SecurityRow
                    icon={
                        <KeyRound
                            className="size-4 text-slate-400"
                            aria-hidden
                        />
                    }
                    title="Change Password"
                    description="Update your Super Admin password securely."
                    action={
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-9"
                            onClick={() => setChangePasswordOpen(true)}
                        >
                            Change Password
                        </Button>
                    }
                />

                {/* Password Policy */}
                <SecurityRow
                    icon={
                        <Lock className="size-4 text-slate-400" aria-hidden />
                    }
                    title="Password Policy"
                    description={
                        security.passwordRules
                            ? `Current rules: ${security.passwordRules}`
                            : 'Configure password requirements.'
                    }
                    action={
                        canUpdate ? (
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-9"
                                onClick={() => setPasswordPolicyOpen(true)}
                            >
                                Edit Password Policy
                            </Button>
                        ) : null
                    }
                />

                {/* Session Security */}
                <SecurityRow
                    icon={
                        <Timer className="size-4 text-slate-400" aria-hidden />
                    }
                    title="Session Security"
                    description={`Driver: ${s.driver} · Lifetime: ${s.lifetime} min · Secure cookie: ${s.secure ? 'yes' : 'no'}`}
                    action={
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-9"
                            onClick={() => setSessionOpen(true)}
                        >
                            Session Security
                        </Button>
                    }
                />

                {/* Two-Factor — only shown if supported */}
                {security.twoFactorEnabled ? (
                    <SecurityRow
                        icon={
                            <ShieldCheck
                                className="size-4 text-slate-400"
                                aria-hidden
                            />
                        }
                        title="Two-Factor Authentication"
                        description="Two-factor authentication is supported."
                        action={<Badge variant="outline">Available</Badge>}
                    />
                ) : (
                    <SecurityRow
                        icon={
                            <ShieldCheck
                                className="size-4 text-slate-400"
                                aria-hidden
                            />
                        }
                        title="Two-Factor Authentication"
                        description="Not enabled in this application. No inert toggle is shown."
                        action={
                            <Badge variant="outline" className="text-slate-500">
                                Not supported
                            </Badge>
                        }
                    />
                )}
            </CardContent>

            <ChangePasswordModal
                open={changePasswordOpen}
                onOpenChange={setChangePasswordOpen}
            />

            <PasswordPolicyModal
                open={passwordPolicyOpen}
                onOpenChange={setPasswordPolicyOpen}
                policy={security.passwordPolicy}
            />

            <SettingsModal
                open={sessionOpen}
                onOpenChange={setSessionOpen}
                title="Session Security"
                description="Current session configuration and controls."
                hideFooter
            >
                <div className="space-y-4">
                    <dl className="space-y-2 text-sm">
                        <InfoRow label="Session driver" value={s.driver} />
                        <InfoRow
                            label="Session lifetime"
                            value={`${s.lifetime} minutes`}
                        />
                        <InfoRow
                            label="Secure cookie"
                            value={s.secure ? 'Enabled' : 'Disabled'}
                        />
                        <InfoRow
                            label="Encrypted session"
                            value={s.encrypt ? 'Enabled' : 'Disabled'}
                        />
                        <InfoRow label="SameSite" value={s.sameSite} />
                        <InfoRow
                            label="Active sessions"
                            value={String(s.currentSessionCount)}
                        />
                    </dl>

                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                        Session lifetime and cookie flags are configured at the
                        server/environment level (
                        <code>{s.lifetimeEnvKey}</code>,{' '}
                        <code>SESSION_SECURE_COOKIE</code>,{' '}
                        <code>SESSION_ENCRYPT</code>). They cannot be safely
                        changed at runtime here, so they are shown read-only
                        rather than pretending to be saved.
                    </div>

                    <div className="flex items-center gap-3">
                        <Users className="size-4 text-slate-400" aria-hidden />
                        <div className="flex-1">
                            <p className="text-sm font-medium text-slate-800">
                                Force logout of other sessions
                            </p>
                            <p className="text-xs text-slate-500">
                                Ends every other session for your account. Your
                                current session stays signed in.
                            </p>
                        </div>
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-9"
                            disabled={loggingOut}
                            onClick={forceLogoutOthers}
                        >
                            {loggingOut ? 'Logging out…' : 'Force logout'}
                        </Button>
                    </div>

                    <div className="flex justify-end">
                        <Button
                            type="button"
                            variant="outline"
                            className="h-10"
                            onClick={() => setSessionOpen(false)}
                        >
                            Close
                        </Button>
                    </div>
                </div>
            </SettingsModal>
        </Card>
    );
}

function SecurityRow({
    icon,
    title,
    description,
    action,
}: {
    icon: React.ReactNode;
    title: string;
    description: string;
    action: React.ReactNode;
}) {
    return (
        <div className="flex flex-col gap-3 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-start gap-3">
                <span className="mt-0.5">{icon}</span>
                <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">
                        {title}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                        {description}
                    </p>
                </div>
            </div>
            <div className="shrink-0">{action}</div>
        </div>
    );
}

function InfoRow({ label, value }: { label: string; value: string }) {
    return (
        <div className="flex items-center justify-between border-t border-slate-100 pt-2 first:border-t-0 first:pt-0">
            <dt className="text-slate-500">{label}</dt>
            <dd className="font-medium text-slate-800">{value}</dd>
        </div>
    );
}
