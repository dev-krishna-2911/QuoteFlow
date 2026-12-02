import { useForm } from '@inertiajs/react';
import { useEffect } from 'react';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

/**
 * Add Employee. Department is forced server-side to the authenticated admin's
 * own active department (read-only here; backend never trusts a sent ID).
 */
export function AddEmployeeModal({
    open,
    onOpenChange,
    departmentName,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    departmentName: string | null;
    canImportCsv?: boolean;
}) {
    const form = useForm({
        name: '',
        email: '',
        password: '',
        password_confirmation: '',
        status: 'active',
        role: 'sales-executive',
    });

    useEffect(() => {
        if (!open) form.reset();
    }, [open]);

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        form.post('/department-admin/employees', {
            preserveScroll: true,
            onSuccess: () => {
                form.reset();
                onOpenChange(false);
            },
        });
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Add Employee</DialogTitle>
                    <DialogDescription>
                        Add an employee to your department. Set their login
                        email and password; passwords are securely hashed and
                        never shown.
                    </DialogDescription>
                </DialogHeader>
                <form onSubmit={submit} className="grid gap-4">
                    <div className="grid gap-2">
                        <label className="text-sm font-medium text-slate-700">
                            Employee Name
                        </label>
                        <Input
                            value={form.data.name}
                            onChange={(e) =>
                                form.setData('name', e.target.value)
                            }
                            className="h-11 border-slate-300 focus-visible:border-blue-500 focus-visible:ring-blue-500/30"
                            aria-invalid={Boolean(form.errors.name)}
                        />
                        {form.errors.name ? (
                            <p className="text-sm text-red-600">
                                {form.errors.name}
                            </p>
                        ) : null}
                    </div>
                    <div className="grid gap-2">
                        <label className="text-sm font-medium text-slate-700">
                            Email
                        </label>
                        <Input
                            type="email"
                            value={form.data.email}
                            onChange={(e) =>
                                form.setData('email', e.target.value)
                            }
                            className="h-11 border-slate-300 focus-visible:border-blue-500 focus-visible:ring-blue-500/30"
                            aria-invalid={Boolean(form.errors.email)}
                        />
                        {form.errors.email ? (
                            <p className="text-sm text-red-600">
                                {form.errors.email}
                            </p>
                        ) : null}
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                        <div className="grid gap-2">
                            <label className="text-sm font-medium text-slate-700">
                                Password
                            </label>
                            <Input
                                type="password"
                                autoComplete="new-password"
                                value={form.data.password}
                                onChange={(e) =>
                                    form.setData('password', e.target.value)
                                }
                                className="h-11 border-slate-300 focus-visible:border-blue-500 focus-visible:ring-blue-500/30"
                                aria-invalid={Boolean(form.errors.password)}
                            />
                            {form.errors.password ? (
                                <p className="text-sm text-red-600">
                                    {form.errors.password}
                                </p>
                            ) : null}
                        </div>
                        <div className="grid gap-2">
                            <label className="text-sm font-medium text-slate-700">
                                Confirm Password
                            </label>
                            <Input
                                type="password"
                                autoComplete="new-password"
                                value={form.data.password_confirmation}
                                onChange={(e) =>
                                    form.setData(
                                        'password_confirmation',
                                        e.target.value,
                                    )
                                }
                                className="h-11 border-slate-300 focus-visible:border-blue-500 focus-visible:ring-blue-500/30"
                                aria-invalid={Boolean(
                                    form.errors.password_confirmation,
                                )}
                            />
                            {form.errors.password_confirmation ? (
                                <p className="text-sm text-red-600">
                                    {form.errors.password_confirmation}
                                </p>
                            ) : null}
                        </div>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                        <div className="grid gap-2">
                            <label className="text-sm font-medium text-slate-700">
                                Employee Role
                            </label>
                            <Input
                                value="Sales Executive"
                                readOnly
                                className="h-11 border-slate-300 bg-slate-50"
                            />
                        </div>
                        <div className="grid gap-2">
                            <label className="text-sm font-medium text-slate-700">
                                Account Status
                            </label>
                            <select
                                className="h-11 rounded-md border border-slate-300 bg-white px-3 text-sm"
                                value={form.data.status}
                                onChange={(e) =>
                                    form.setData('status', e.target.value)
                                }
                            >
                                <option value="active">Active</option>
                                <option value="inactive">Inactive</option>
                            </select>
                        </div>
                    </div>
                    <div className="grid gap-2">
                        <label className="text-sm font-medium text-slate-700">
                            Department
                        </label>
                        <Input
                            value={departmentName ?? 'Your department'}
                            readOnly
                            className="h-11 border-slate-300 bg-slate-50"
                        />
                        <p className="text-xs text-slate-500">
                            Automatically assigned to your department; cannot be
                            changed.
                        </p>
                    </div>
                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => onOpenChange(false)}
                            disabled={form.processing}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            className="bg-blue-600 hover:bg-blue-700"
                            disabled={form.processing}
                        >
                            {form.processing ? 'Adding…' : 'Add Employee'}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
