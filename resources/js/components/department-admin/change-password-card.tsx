import { useForm } from '@inertiajs/react';
import InputError from '@/components/input-error';
import PasswordInput from '@/components/password-input';
import { Button } from '@/components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { Label } from '@/components/ui/label';

const fields = [
    ['current_password', 'Current password', 'current-password'],
    ['password', 'New password', 'new-password'],
    ['password_confirmation', 'Confirm new password', 'new-password'],
] as const;

/** The admin's own password; the server checks the current one first. */
export function ChangePasswordCard({
    passwordRules,
}: {
    passwordRules: string;
}) {
    const form = useForm({
        current_password: '',
        password: '',
        password_confirmation: '',
    });

    return (
        <Card className="rounded-2xl border-slate-200 shadow-sm">
            <CardHeader>
                <CardTitle className="text-base text-slate-900">
                    Change your password
                </CardTitle>
                <CardDescription>
                    Enter your current password to confirm it is you.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <form
                    className="space-y-4"
                    onSubmit={(event) => {
                        event.preventDefault();
                        form.put('/settings/password', {
                            preserveScroll: true,
                            onSuccess: () => form.reset(),
                            onError: () => form.reset(),
                        });
                    }}
                >
                    {fields.map(([name, label, autoComplete]) => (
                        <div key={name} className="grid gap-2">
                            <Label htmlFor={name}>{label}</Label>
                            <PasswordInput
                                id={name}
                                name={name}
                                required
                                autoComplete={autoComplete}
                                passwordrules={
                                    autoComplete === 'new-password'
                                        ? passwordRules
                                        : undefined
                                }
                                value={form.data[name]}
                                onChange={(e) =>
                                    form.setData(name, e.target.value)
                                }
                            />
                            <InputError message={form.errors[name]} />
                        </div>
                    ))}
                    <Button
                        type="submit"
                        className="bg-blue-600 hover:bg-blue-700"
                        disabled={form.processing}
                    >
                        Change password
                    </Button>
                </form>
            </CardContent>
        </Card>
    );
}
