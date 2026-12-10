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
import { formatDateTime } from '@/lib/format';
import type { AuditLog } from '@/types/super-admin';

/**
 * Permanently delete a single audit log after the acting Super Admin confirms
 * their current account password. Password verification happens server-side;
 * the modal stays open (and the record stays visible) on failure.
 */
export function AuditLogDeleteModal({
    log,
    open,
    onOpenChange,
}: {
    log: AuditLog | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    const form = useForm({ current_password: '' });

    const close = () => {
        form.reset();
        form.clearErrors();
        onOpenChange(false);
    };

    const submit = (e: React.FormEvent) => {
        e.preventDefault();

        if (!log || form.processing) {
            return;
        }

        form.delete(`/super-admin/audit-logs/${log.id}`, {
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

    const target = log?.targetType
        ? `${log.targetType}#${log.targetId ?? ''}`
        : '—';

    return (
        <Dialog
            open={open}
            onOpenChange={(value) => (value ? onOpenChange(true) : close())}
        >
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 text-red-600">
                        <Trash2 className="size-5" aria-hidden />
                        Delete Audit Log
                    </DialogTitle>
                    <DialogDescription>
                        You are about to permanently delete this audit log
                        record. This action cannot be undone.
                    </DialogDescription>
                </DialogHeader>

                {log ? (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
                        <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-2 text-red-700">
                            <AlertTriangle
                                className="mt-0.5 size-4 shrink-0"
                                aria-hidden
                            />
                            <p className="text-xs">
                                The deletion is itself recorded in the audit
                                log. All other records are left untouched.
                            </p>
                        </div>
                        <dl className="mt-3 grid grid-cols-[7rem_1fr] gap-x-3 gap-y-1.5">
                            <dt className="text-slate-500">Audit log ID</dt>
                            <dd className="font-medium text-slate-900">
                                #{log.id}
                            </dd>
                            <dt className="text-slate-500">Actor</dt>
                            <dd className="text-slate-800">
                                {log.actor ?? 'system'}
                            </dd>
                            <dt className="text-slate-500">Action</dt>
                            <dd className="font-medium text-slate-900">
                                {log.action}
                            </dd>
                            <dt className="text-slate-500">Target</dt>
                            <dd className="break-all text-slate-800">
                                {target}
                            </dd>
                            <dt className="text-slate-500">Department</dt>
                            <dd className="text-slate-800">
                                {log.department ?? '—'}
                            </dd>
                            <dt className="text-slate-500">Timestamp</dt>
                            <dd className="text-slate-800">
                                {log.createdAt
                                    ? formatDateTime(log.createdAt)
                                    : '—'}
                            </dd>
                        </dl>
                    </div>
                ) : null}

                <form onSubmit={submit} className="grid gap-3">
                    <div className="grid gap-2">
                        <label
                            htmlFor="audit-log-delete-password"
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
                                id="audit-log-delete-password"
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
                                        ? 'audit-log-delete-password-error'
                                        : undefined
                                }
                            />
                        </div>
                        {form.errors.current_password ? (
                            <p
                                id="audit-log-delete-password-error"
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
                                'Permanently Delete'
                            )}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
