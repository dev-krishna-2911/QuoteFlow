import { Head } from '@inertiajs/react';
import Heading from '@/components/heading';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

type Dept = {
    id: number;
    name: string;
    code: string | null;
    description: string | null;
    status: string;
};

export default function DepartmentAdminDepartment({
    department,
}: {
    department: Dept;
}) {
    return (
        <>
            <Head title={department.name} />
            <div className="flex h-full flex-1 flex-col gap-6 rounded-xl p-4">
                <Heading
                    title={department.name}
                    description={department.code ?? undefined}
                />
                <Card className="max-w-2xl">
                    <CardHeader>
                        <CardTitle>Department</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2 text-sm">
                        <div className="flex items-center gap-2">
                            Status{' '}
                            <Badge
                                variant={
                                    department.status === 'active'
                                        ? 'default'
                                        : 'secondary'
                                }
                            >
                                {department.status}
                            </Badge>
                        </div>
                        <p>
                            <span className="text-muted-foreground">Code:</span>{' '}
                            {department.code ?? '—'}
                        </p>
                        <p>
                            <span className="text-muted-foreground">
                                Description:
                            </span>{' '}
                            {department.description ?? '—'}
                        </p>
                    </CardContent>
                </Card>
            </div>
        </>
    );
}
