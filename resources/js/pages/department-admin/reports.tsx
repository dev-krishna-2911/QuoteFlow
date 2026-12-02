import { Head } from '@inertiajs/react';
import Heading from '@/components/heading';
import { Card, CardContent } from '@/components/ui/card';

type Dept = { id: number; name: string; code: string | null; status: string };
type Report = {
    totalEmployees: number;
    auditEvents: number;
    hasQuotationData: boolean;
    hasCustomerData: boolean;
};

export default function DepartmentAdminReports({
    department,
    report,
}: {
    department: Dept;
    report: Report;
}) {
    return (
        <>
            <Head title="Reports" />
            <div className="flex h-full flex-1 flex-col gap-6 rounded-xl p-4">
                <Heading
                    title="Department reports"
                    description={`Only ${department.name}. No platform-wide data.`}
                />
                <div className="grid gap-4 sm:grid-cols-3">
                    <Card>
                        <CardContent className="pt-6">
                            <p className="text-sm text-muted-foreground">
                                Total employees
                            </p>
                            <p className="text-2xl font-semibold">
                                {report.totalEmployees}
                            </p>
                        </CardContent>
                    </Card>
                    <Card>
                        <CardContent className="pt-6">
                            <p className="text-sm text-muted-foreground">
                                Audit events
                            </p>
                            <p className="text-2xl font-semibold">
                                {report.auditEvents}
                            </p>
                        </CardContent>
                    </Card>
                    <Card>
                        <CardContent className="pt-6">
                            <p className="text-sm text-muted-foreground">
                                Quotations
                            </p>
                            <p className="text-sm">
                                {report.hasQuotationData
                                    ? 'available'
                                    : 'Unavailable (no table)'}
                            </p>
                        </CardContent>
                    </Card>
                </div>
                {!report.hasQuotationData && (
                    <p className="text-sm text-muted-foreground">
                        Quotation/customer reports unavailable in this codebase;
                        nothing invented.
                    </p>
                )}
            </div>
        </>
    );
}
