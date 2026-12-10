import { useForm } from '@inertiajs/react';
import { useEffect } from 'react';
import { toast } from 'sonner';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SettingsModal } from './SettingsModal';

export type PasswordPolicy = {
    password_min_length: number;
    password_require_uppercase: boolean;
    password_require_lowercase: boolean;
    password_require_number: boolean;
    password_require_special: boolean;
};

/**
 * Edit Password Policy small modal. Applies to future password changes and
 * user creation; never silently weakens production baseline (enforced server-side).
 */
export function PasswordPolicyModal({
    open,
    onOpenChange,
    policy,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    policy: PasswordPolicy;
}) {
    const form = useForm<PasswordPolicy>({ ...policy });

    useEffect(() => {
        if (open) {
            form.setData({ ...policy });
            form.clearErrors();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    const submit = () => {
        form.post('/super-admin/settings/security', {
            preserveScroll: true,
            onSuccess: () => {
                toast.success('Password policy saved.');
                onOpenChange(false);
            },
        });
    };

    const toggle =
        (key: keyof PasswordPolicy) => (checked: boolean | 'indeterminate') =>
            form.setData(key, checked === true);

    const errors = form.errors as Record<string, string | undefined>;

    return (
        <SettingsModal
            open={open}
            onOpenChange={onOpenChange}
            title="Edit Password Policy"
            description="Applied to future password changes and user creation."
            processing={form.processing}
            onSave={submit}
            onCancel={() => form.setData({ ...policy })}
        >
            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    submit();
                }}
                className="flex flex-col gap-4"
            >
                <div className="grid gap-2">
                    <Label
                        htmlFor="password_min_length"
                        className="text-sm font-medium text-slate-700"
                    >
                        Minimum password length
                    </Label>
                    <Input
                        id="password_min_length"
                        type="number"
                        min={8}
                        max={128}
                        value={form.data.password_min_length}
                        onChange={(e) =>
                            form.setData(
                                'password_min_length',
                                Number(e.target.value),
                            )
                        }
                        className="h-11 border-slate-300 focus-visible:border-blue-500 focus-visible:ring-blue-500/30"
                    />
                    {errors.password_min_length ? (
                        <p className="text-sm font-medium text-red-600">
                            {errors.password_min_length}
                        </p>
                    ) : null}
                </div>

                <PolicyCheck
                    id="password_require_uppercase"
                    label="Require uppercase letter"
                    checked={form.data.password_require_uppercase}
                    onCheckedChange={toggle('password_require_uppercase')}
                />
                <PolicyCheck
                    id="password_require_lowercase"
                    label="Require lowercase letter"
                    checked={form.data.password_require_lowercase}
                    onCheckedChange={toggle('password_require_lowercase')}
                />
                <PolicyCheck
                    id="password_require_number"
                    label="Require number"
                    checked={form.data.password_require_number}
                    onCheckedChange={toggle('password_require_number')}
                />
                <PolicyCheck
                    id="password_require_special"
                    label="Require special character"
                    checked={form.data.password_require_special}
                    onCheckedChange={toggle('password_require_special')}
                />
            </form>
        </SettingsModal>
    );
}

function PolicyCheck({
    id,
    label,
    checked,
    onCheckedChange,
}: {
    id: string;
    label: string;
    checked: boolean;
    onCheckedChange: (checked: boolean | 'indeterminate') => void;
}) {
    return (
        <div className="flex items-center gap-3">
            <Checkbox
                id={id}
                checked={checked}
                onCheckedChange={onCheckedChange}
                className="size-4 border-slate-300 data-[state=checked]:border-blue-600 data-[state=checked]:bg-blue-600 data-[state=checked]:text-white"
            />
            <Label htmlFor={id} className="text-sm font-medium text-slate-700">
                {label}
            </Label>
        </div>
    );
}
