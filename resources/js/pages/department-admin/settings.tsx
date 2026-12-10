import { Head } from '@inertiajs/react';
import Heading from '@/components/heading';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

type Dept = {
    id: number;
    name: string;
    code: string | null;
    description: string | null;
    status: string;
};

export default function DepartmentAdminSettings({
    department,
}: {
    department: Dept;
}) {
    return (
        <>
            <Head title="Settings" />
            <div className="flex h-full flex-1 flex-col gap-6 rounded-xl p-4">
                <Heading
                    title="Department settings"
                    description={`Only ${department.name}. Read-only.`}
                />
                <Card className="max-w-2xl">
                    <CardHeader>
                        <CardTitle>Assigned department</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-1 text-sm">
                        <p>
                            <span className="text-muted-foreground">Name:</span>{' '}
                            {department.name}
                        </p>
                        <p>
                            <span className="text-muted-foreground">Code:</span>{' '}
                            {department.code ?? '—'}
                        </p>
                        <p>
                            <span className="text-muted-foreground">
                                Status:
                            </span>{' '}
                            {department.status}
                        </p>
                        <p className="pt-2 text-muted-foreground">
                            Department-level changes are managed by Super Admin.
                            Department Admins cannot access other departments.
                        </p>
                    </CardContent>
                </Card>
            </div>
        </>
    );
}
