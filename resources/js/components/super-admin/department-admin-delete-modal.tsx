import { useForm } from '@inertiajs/react';
import { Lock, UserMinus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';

export type AdminDeletionTarget = {
    membershipId: number;
    name: string | null;
    email: string | null;
    department: string | null;
};

/**
 * Permanently delete a Department Admin. Requires the acting Super Admin's
 * current account password, verified server-side. Modal stays open on error;
 * password is never sent to audit logs. Nothing happens until confirmed.
 */
export function DepartmentAdminDeleteModal({
    target,
    open,
    onOpenChange,
    onDeleted,
}: {
    target: AdminDeletionTarget | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onDeleted?: () => void;
}) {
    const form = useForm({ current_password: '' });

    const close = () => {
        form.reset();
        form.clearErrors();
        onOpenChange(false);
    };

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!target) {
            return;
        }

        form.post(`/super-admin/admins/${target.membershipId}/delete`, {
            preserveScroll: true,
            onSuccess: () => {
                form.reset();
                onOpenChange(false);
                onDeleted?.();
            },
            // keep modal open on error so the Super Admin can retry
            onError: () => form.setData('current_password', ''),
        });
    };

    return (
        <Dialog
            open={open}
            onOpenChange={(v) => (v ? onOpenChange(true) : close())}
        >
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 text-red-600">
                        <UserMinus className="size-5" aria-hidden />
                        Delete Admin
                    </DialogTitle>
                    <DialogDescription>
                        Permanently delete this Department Admin. This cannot be
                        undone.
                    </DialogDescription>
                </DialogHeader>

                {target ? (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
                        <p className="text-slate-500">Department Admin</p>
                        <p className="font-semibold text-slate-900">
                            {target.name ?? '—'}
                        </p>
                        <p className="text-slate-600">{target.email ?? '—'}</p>
                        <p className="mt-1 text-slate-500">
                            Department:{' '}
                            <span className="font-medium text-slate-800">
                                {target.department ?? '—'}
                            </span>
                        </p>
                        <ul className="mt-2 list-disc space-y-0.5 pl-4 text-xs text-slate-500">
                            <li>Deletion is permanent.</li>
                            <li>Recorded in the audit log.</li>
                            <li>
                                Employees, department, features, history are
                                preserved.
                            </li>
                        </ul>
                    </div>
                ) : null}

                <form onSubmit={submit} className="grid gap-3">
                    <div className="grid gap-2">
                        <label className="text-sm font-medium text-slate-700">
                            Super Admin password
                        </label>
                        <div className="relative">
                            <Lock
                                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
                                aria-hidden
                            />
                            <Input
                                type="password"
                                autoComplete="current-password"
                                value={form.data.current_password}
                                onChange={(e) =>
                                    form.setData(
                                        'current_password',
                                        e.target.value,
                                    )
                                }
                                placeholder="Enter your current password"
                                className="h-11 border-slate-300 pl-9 focus-visible:border-blue-500 focus-visible:ring-blue-500/30"
                                aria-invalid={Boolean(
                                    form.errors.current_password,
                                )}
                                aria-describedby={
                                    form.errors.current_password
                                        ? 'delete-admin-password-error'
                                        : undefined
                                }
                            />
                        </div>
                        {form.errors.current_password ? (
                            <p
                                id="delete-admin-password-error"
                                className="text-sm text-red-600"
                            >
                                {form.errors.current_password}
                            </p>
                        ) : null}
                    </div>

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={close}
                            disabled={form.processing}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            variant="destructive"
                            disabled={
                                form.processing || !form.data.current_password
                            }
                        >
                            {form.processing ? 'Deleting…' : 'Confirm deletion'}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
