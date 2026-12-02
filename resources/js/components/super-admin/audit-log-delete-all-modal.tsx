import { useForm } from '@inertiajs/react';
import { AlertTriangle, Loader2, Lock, Trash2 } from 'lucide-react';
import PasswordInput from '@/components/password-input';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';

/**
 * Permanently delete every audit log at once after the acting Super Admin
 * confirms their current password. Verification is server-side. A single
 * `audit_log.all_permanently_deleted` event is kept so the purge stays auditable.
 */
export function AuditLogDeleteAllModal({
    open,
    onOpenChange,
    total,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    total: number;
}) {
    const form = useForm({ current_password: '' });

    const close = () => {
        form.reset();
        form.clearErrors();
        onOpenChange(false);
    };

    const submit = (e: React.FormEvent) => {
        e.preventDefault();

        if (form.processing) {
            return;
        }

        form.delete('/super-admin/audit-logs', {
            preserveScroll: true,
            preserveState: true,
            onSuccess: () => {
                form.reset();
                form.clearErrors();
                onOpenChange(false);
            },
            // Keep the modal open on error so the Super Admin can retry.
            onError: () => form.setData('current_password', ''),
        });
    };

    return (
        <Dialog
            open={open}
            onOpenChange={(value) => (value ? onOpenChange(true) : close())}
        >
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 text-red-600">
                        <Trash2 className="size-5" aria-hidden />
                        Delete All Audit Logs
                    </DialogTitle>
                    <DialogDescription>
                        You are about to permanently delete all audit log
                        records. This action cannot be undone.
                    </DialogDescription>
                </DialogHeader>

                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
                    <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-2 text-red-700">
                        <AlertTriangle
                            className="mt-0.5 size-4 shrink-0"
                            aria-hidden
                        />
                        <p className="text-xs">
                            This removes every existing audit record at once.
                            One purge event will be kept so the deletion itself
                            remains auditable.
                        </p>
                    </div>
                    <p className="mt-3 text-slate-500">
                        Total audit records in database:{' '}
                        <span className="font-semibold text-slate-900">
                            {total}
                        </span>
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                        This deletes every audit log, regardless of the active
                        search or filters.
                    </p>
                </div>

                <form onSubmit={submit} className="grid gap-3">
                    <div className="grid gap-2">
                        <label
                            htmlFor="audit-log-delete-all-password"
                            className="text-sm font-medium text-slate-700"
                        >
                            Enter your Super Admin password
                        </label>
                        <div className="relative">
                            <Lock
                                className="pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2 text-slate-400"
                                aria-hidden
                            />
                            <PasswordInput
                                id="audit-log-delete-all-password"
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
                                disabled={form.processing}
                                aria-invalid={Boolean(
                                    form.errors.current_password,
                                )}
                                aria-describedby={
                                    form.errors.current_password
                                        ? 'audit-log-delete-all-password-error'
                                        : undefined
                                }
                            />
                        </div>
                        {form.errors.current_password ? (
                            <p
                                id="audit-log-delete-all-password-error"
                                className="text-sm text-red-600"
                                role="alert"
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
                            {form.processing ? (
                                <>
                                    <Loader2
                                        className="size-4 animate-spin"
                                        aria-hidden
                                    />
                                    Deleting…
                                </>
                            ) : (
                                'Permanently Delete All'
                            )}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
