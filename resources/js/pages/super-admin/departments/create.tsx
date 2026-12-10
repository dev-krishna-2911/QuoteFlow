import { Head, Link, useForm, usePage } from '@inertiajs/react';
import { useState } from 'react';
import Heading from '@/components/heading';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import type { UserOption } from '@/types/super-admin';

type AdminMode = 'none' | 'create' | 'existing';

export default function DepartmentCreate() {
    const { props } = usePage<{
        users?: UserOption[];
        auth?: { user?: { id?: number }; isSuperAdmin?: boolean };
    }>();
    const superAdminId = props.auth?.user?.id;
    // Existing eligible admins: active, not Super Admin.
    const eligibleAdmins = (props.users ?? []).filter(
        (u) => u.id !== superAdminId,
    );

    const { data, setData, post, processing, errors } = useForm({
        name: '',
        code: '',
        description: '',
        status: 'active',
        admin_mode: 'create' as AdminMode,
        admin_user_id: '',
        admin_name: '',
        admin_email: '',
        admin_password: '',
        admin_password_confirmation: '',
    });
    const [mode, setMode] = useState<AdminMode>('create');

    function chooseMode(next: AdminMode) {
        setMode(next);
        setData('admin_mode', next);
    }

    function submit(e: React.FormEvent) {
        e.preventDefault();
        post('/super-admin/departments');
    }

    return (
        <>
            <Head title="Create department" />
            <div className="flex h-full flex-1 flex-col gap-6 rounded-xl p-4">
                <Heading
                    title="Create department"
                    description="Create a department and its Department Admin in one workflow. Uses your existing tables."
                />
                <Card className="max-w-2xl">
                    <CardHeader>
                        <CardTitle>Department details</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <form onSubmit={submit} className="grid gap-4">
                            <div className="grid gap-1">
                                <label className="text-sm">
                                    Department Name
                                </label>
                                <Input
                                    value={data.name}
                                    onChange={(e) =>
                                        setData('name', e.target.value)
                                    }
                                />
                                {errors.name && (
                                    <p className="text-sm text-destructive">
                                        {errors.name}
                                    </p>
                                )}
                            </div>
                            <div className="grid gap-1">
                                <label className="text-sm">
                                    Department Code
                                </label>
                                <Input
                                    value={data.code}
                                    onChange={(e) =>
                                        setData('code', e.target.value)
                                    }
                                    placeholder="Unique code"
                                />
                                {errors.code && (
                                    <p className="text-sm text-destructive">
                                        {errors.code}
                                    </p>
                                )}
                            </div>
                            <div className="grid gap-1">
                                <label className="text-sm">
                                    Department Description
                                </label>
                                <textarea
                                    className="min-h-24 rounded-md border bg-background px-3 py-2 text-sm"
                                    value={data.description}
                                    onChange={(e) =>
                                        setData('description', e.target.value)
                                    }
                                />
                                {errors.description && (
                                    <p className="text-sm text-destructive">
                                        {errors.description}
                                    </p>
                                )}
                            </div>
                            <div className="grid gap-1">
                                <label className="text-sm">
                                    Department Status
                                </label>
                                <select
                                    className="h-9 rounded-md border bg-background px-3 text-sm"
                                    value={data.status}
                                    onChange={(e) =>
                                        setData('status', e.target.value)
                                    }
                                >
                                    <option value="active">Active</option>
                                    <option value="inactive">Inactive</option>
                                </select>
                            </div>

                            <hr className="my-2" />

                            <div className="grid gap-1">
                                <label className="text-sm font-medium">
                                    Department Admin
                                </label>
                                <div className="flex flex-wrap gap-3 text-sm">
                                    <label className="flex items-center gap-2">
                                        <input
                                            type="radio"
                                            name="admin_mode"
                                            checked={mode === 'create'}
                                            onChange={() =>
                                                chooseMode('create')
                                            }
                                        />{' '}
                                        Create new Department Admin
                                    </label>
                                    <label className="flex items-center gap-2">
                                        <input
                                            type="radio"
                                            name="admin_mode"
                                            checked={mode === 'existing'}
                                            onChange={() =>
                                                chooseMode('existing')
                                            }
                                        />{' '}
                                        Assign existing eligible admin
                                    </label>
                                    <label className="flex items-center gap-2">
                                        <input
                                            type="radio"
                                            name="admin_mode"
                                            checked={mode === 'none'}
                                            onChange={() => chooseMode('none')}
                                        />{' '}
                                        No admin yet
                                    </label>
                                </div>
                                {errors.admin_mode && (
                                    <p className="text-sm text-destructive">
                                        {errors.admin_mode}
                                    </p>
                                )}
                            </div>

                            {mode === 'create' && (
                                <>
                                    <div className="grid gap-1">
                                        <label className="text-sm">
                                            Department Admin Name
                                        </label>
                                        <Input
                                            value={data.admin_name}
                                            onChange={(e) =>
                                                setData(
                                                    'admin_name',
                                                    e.target.value,
                                                )
                                            }
                                        />
                                        {errors.admin_name && (
                                            <p className="text-sm text-destructive">
                                                {errors.admin_name}
                                            </p>
                                        )}
                                    </div>
                                    <div className="grid gap-1">
                                        <label className="text-sm">
                                            Department Admin Email
                                        </label>
                                        <Input
                                            type="email"
                                            value={data.admin_email}
                                            onChange={(e) =>
                                                setData(
                                                    'admin_email',
                                                    e.target.value,
                                                )
                                            }
                                        />
                                        {errors.admin_email && (
                                            <p className="text-sm text-destructive">
                                                {errors.admin_email}
                                            </p>
                                        )}
                                    </div>
                                    <div className="grid gap-1">
                                        <label className="text-sm">
                                            Department Admin Password
                                        </label>
                                        <Input
                                            type="password"
                                            value={data.admin_password}
                                            onChange={(e) =>
                                                setData(
                                                    'admin_password',
                                                    e.target.value,
                                                )
                                            }
                                            autoComplete="new-password"
                                        />
                                        {errors.admin_password && (
                                            <p className="text-sm text-destructive">
                                                {errors.admin_password}
                                            </p>
                                        )}
                                    </div>
                                    <div className="grid gap-1">
                                        <label className="text-sm">
                                            Confirm Password
                                        </label>
                                        <Input
                                            type="password"
                                            value={
                                                data.admin_password_confirmation
                                            }
                                            onChange={(e) =>
                                                setData(
                                                    'admin_password_confirmation',
                                                    e.target.value,
                                                )
                                            }
                                            autoComplete="new-password"
                                        />
                                    </div>
                                </>
                            )}

                            {mode === 'existing' && (
                                <div className="grid gap-1">
                                    <label className="text-sm">
                                        Existing eligible admin
                                    </label>
                                    <select
                                        className="h-9 rounded-md border bg-background px-3 text-sm"
                                        value={data.admin_user_id}
                                        onChange={(e) =>
                                            setData(
                                                'admin_user_id',
                                                e.target.value,
                                            )
                                        }
                                    >
                                        <option value="">Select admin</option>
                                        {eligibleAdmins.map((u) => (
                                            <option key={u.id} value={u.id}>
                                                {u.name} ({u.email})
                                            </option>
                                        ))}
                                    </select>
                                    {errors.admin_user_id && (
                                        <p className="text-sm text-destructive">
                                            {errors.admin_user_id}
                                        </p>
                                    )}
                                    <p className="text-xs text-muted-foreground">
                                        Super Admin accounts cannot be assigned
                                        as Department Admin.
                                    </p>
                                </div>
                            )}

                            <div className="flex gap-2">
                                <Button type="submit" disabled={processing}>
                                    Create Department
                                </Button>
                                <Button asChild variant="outline">
                                    <Link href="/super-admin/departments">
                                        Cancel
                                    </Link>
                                </Button>
                            </div>
                        </form>
                    </CardContent>
                </Card>
            </div>
        </>
    );
}
