import { useForm } from '@inertiajs/react';
import { Lock } from 'lucide-react';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SettingsModal } from './SettingsModal';

/**
 * Change Password small modal. Never persists secrets client-side.
 */
export function ChangePasswordModal({
    open,
    onOpenChange,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    const form = useForm({
        current_password: '',
        password: '',
        password_confirmation: '',
    });

    const reset = () => {
        form.reset();
        form.clearErrors();
    };

    const close = (next: boolean) => {
        if (!next) {
            reset();
        }
        onOpenChange(next);
    };

    const submit = () => {
        form.post('/super-admin/settings/password', {
            preserveScroll: true,
            onSuccess: () => {
                toast.success('Password updated.');
                reset();
                onOpenChange(false); // close after backend confirms
                // Clear fields.
                form.setData({
                    current_password: '',
                    password: '',
                    password_confirmation: '',
                });
            },
            onError: () => {
                // keep modal open, preserve values, show errors
            },
        });
    };

    const errors = form.errors as Record<string, string | undefined>;

    return (
        <SettingsModal
            open={open}
            onOpenChange={close}
            title="Change Password"
            description="Use a strong password. We never display or log your password."
            processing={form.processing}
            onSave={submit}
            saveLabel="Change Password"
            onCancel={reset}
        >
            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    submit();
                }}
                className="flex flex-col gap-4"
            >
                <PasswordField
                    id="current_password"
                    label="Current Password"
                    value={form.data.current_password}
                    error={errors.current_password}
                    onChange={(v) => form.setData('current_password', v)}
                />
                <PasswordField
                    id="password"
                    label="New Password"
                    value={form.data.password}
                    error={errors.password}
                    onChange={(v) => form.setData('password', v)}
                />
                <PasswordField
                    id="password_confirmation"
                    label="Confirm New Password"
                    value={form.data.password_confirmation}
                    error={errors.password_confirmation}
                    onChange={(v) => form.setData('password_confirmation', v)}
                />
            </form>
        </SettingsModal>
    );
}

function PasswordField({
    id,
    label,
    value,
    error,
    onChange,
}: {
    id: string;
    label: string;
    value: string;
    error?: string;
    onChange: (value: string) => void;
}) {
    return (
        <div className="grid gap-2">
            <Label htmlFor={id} className="text-sm font-medium text-slate-700">
                {label}
            </Label>
            <div className="relative">
                <Lock
                    className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
                    aria-hidden
                />
                <Input
                    id={id}
                    type="password"
                    autoComplete={
                        id === 'current_password'
                            ? 'current-password'
                            : 'new-password'
                    }
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    className="h-11 border-slate-300 pl-9 focus-visible:border-blue-500 focus-visible:ring-blue-500/30"
                />
            </div>
            {error ? (
                <p className="text-sm font-medium text-red-600">{error}</p>
            ) : null}
        </div>
    );
}
