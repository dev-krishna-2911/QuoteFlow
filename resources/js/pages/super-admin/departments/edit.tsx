import { Head, Link, useForm } from '@inertiajs/react';
import Heading from '@/components/heading';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import type { Department } from '@/types/super-admin';

export default function DepartmentEdit({
    department,
}: {
    department: Department;
}) {
    const { data, setData, put, processing, errors } = useForm({
        name: department.name,
        code: department.code ?? '',
        description: department.description ?? '',
        status: department.status,
    });

    function submit(e: React.FormEvent) {
        e.preventDefault();
        put(`/super-admin/departments/${department.id}`);
    }

    return (
        <>
            <Head title={`Edit ${department.name}`} />
            <div className="flex h-full flex-1 flex-col gap-6 rounded-xl p-4">
                <Heading
                    title="Edit department"
                    description={department.name}
                />
                <Card className="max-w-2xl">
                    <CardHeader>
                        <CardTitle>Department details</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <form onSubmit={submit} className="grid gap-4">
                            <div className="grid gap-1">
                                <label className="text-sm">Name</label>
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
                                <label className="text-sm">Code</label>
                                <Input
                                    value={data.code}
                                    onChange={(e) =>
                                        setData('code', e.target.value)
                                    }
                                />
                                {errors.code && (
                                    <p className="text-sm text-destructive">
                                        {errors.code}
                                    </p>
                                )}
                            </div>
                            <div className="grid gap-1">
                                <label className="text-sm">Description</label>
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
                                <label className="text-sm">Status</label>
                                <select
                                    className="h-9 rounded-md border bg-background px-3 text-sm"
                                    value={data.status}
                                    onChange={(e) =>
                                        setData(
                                            'status',
                                            e.target
                                                .value as Department['status'],
                                        )
                                    }
                                >
                                    <option value="active">Active</option>
                                    <option value="inactive">Inactive</option>
                                </select>
                            </div>
                            <div className="flex gap-2">
                                <Button type="submit" disabled={processing}>
                                    Save changes
                                </Button>
                                <Button asChild variant="outline">
                                    <Link
                                        href={`/super-admin/departments/${department.id}`}
                                    >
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
