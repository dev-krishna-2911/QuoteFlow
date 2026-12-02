import { Link, router } from '@inertiajs/react';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ConfirmationModal } from '@/components/super-admin/confirmation-modal';
import {
    SearchableSelect,
    type SearchableOption,
} from '@/components/super-admin/searchable-select';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

type DepartmentOption = {
    id: number;
    name: string;
    code: string | null;
    status?: string;
};

type Membership = {
    id: number;
    department_id: number;
    department: string | null;
    department_code: string | null;
    role: string | null;
    role_slug: string | null;
    status: string;
};

type Employee = {
    id: number;
    name: string;
    email: string;
    status: string;
    role: string | null;
    roles: string[];
    is_department_admin: boolean;
    memberships: Membership[];
    department: string | null;
    createdAt: string | null;
};

type Suggestion = {
    user_id: number;
    name: string;
    email: string;
    status: string;
    role: string | null;
    role_slug: string | null;
    department_id: number | null;
    department_name: string | null;
    membership_status: string | null;
};

type EmployeeListResponse = {
    data: Employee[];
    current_page: number;
    last_page: number;
    total: number;
    per_page: number;
};

type SelectedEmployeeInfo = {
    name: string;
    status: string;
    role: string | null;
    department: string | null;
    memberships: Membership[];
};

const EMPTY_INFO: SelectedEmployeeInfo = {
    name: '',
    status: '',
    role: null,
    department: null,
    memberships: [],
};

/**
 * Employee Management card. Real backend filtering + pagination; optional
 * filters combine; searchable department + email; auto status; safe actions.
 */
export function EmployeeManagement() {
    const [departments, setDepartments] = useState<DepartmentOption[]>([]);
    const [departmentId, setDepartmentId] = useState('');
    const [email, setEmail] = useState('');
    const [status, setStatus] = useState('');
    const [emailOptions, setEmailOptions] = useState<SearchableOption[]>([]);
    const [selectedInfo, setSelectedInfo] =
        useState<SelectedEmployeeInfo>(EMPTY_INFO);

    const [list, setList] = useState<EmployeeListResponse>({
        data: [],
        current_page: 1,
        last_page: 1,
        total: 0,
        per_page: 15,
    });
    const [page, setPage] = useState(1);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Filters that are actually applied (draft vs applied separation).
    const [applied, setApplied] = useState({
        department_id: '',
        email: '',
        status: '',
    });

    // Confirmation targets.
    const [deactivateTarget, setDeactivateTarget] = useState<Employee | null>(
        null,
    );
    const [deleteTarget, setDeleteTarget] = useState<Employee | null>(null);
    const [editTarget, setEditTarget] = useState<Employee | null>(null);
    const [editName, setEditName] = useState('');
    const [editEmail, setEditEmail] = useState('');
    const [editError, setEditError] = useState<string | null>(null);

    // Load departments once.
    useEffect(() => {
        fetch('/super-admin/employees/departments', {
            headers: { Accept: 'application/json' },
            credentials: 'same-origin',
        })
            .then((r) => r.json())
            .then((data) => setDepartments(data.departments ?? []))
            .catch(() => setDepartments([]));
    }, []);

    const fetchList = useCallback(
        async (
            params: { department_id: string; email: string; status: string },
            pageNumber: number,
        ) => {
            setLoading(true);
            setError(null);

            try {
                const qs = new URLSearchParams({ page: String(pageNumber) });
                if (params.department_id)
                    qs.set('department_id', params.department_id);
                if (params.email) qs.set('email', params.email);
                if (params.status) qs.set('status', params.status);

                const res = await fetch(
                    `/super-admin/employees/list?${qs.toString()}`,
                    {
                        headers: { Accept: 'application/json' },
                        credentials: 'same-origin',
                    },
                );

                if (!res.ok) throw new Error('Failed to load employees');

                const data: EmployeeListResponse = await res.json();
                setList(data);
            } catch (e) {
                setError(
                    e instanceof Error ? e.message : 'Failed to load employees',
                );
            } finally {
                setLoading(false);
            }
        },
        [],
    );

    useEffect(() => {
        void fetchList(applied, page);
    }, [applied, page, fetchList]);

    // Email suggestions scoped to selected department.
    const loadEmailSuggestions = useCallback(
        async (search: string, deptId: string) => {
            try {
                const qs = new URLSearchParams({ search });
                if (deptId) qs.set('department_id', deptId);

                const res = await fetch(
                    `/super-admin/employees/suggestions?${qs.toString()}`,
                    {
                        headers: { Accept: 'application/json' },
                        credentials: 'same-origin',
                    },
                );
                const data = await res.json();
                const suggestions: Suggestion[] = data.suggestions ?? [];
                setEmailOptions(
                    suggestions.map((s) => ({
                        value: s.email,
                        label: s.email,
                        description: `${s.name} · ${s.department_name ?? 'No department'} · ${s.status}`,
                        ...s,
                    })),
                );
            } catch {
                setEmailOptions([]);
            }
        },
        [],
    );

    useEffect(() => {
        void loadEmailSuggestions('', departmentId);
    }, [departmentId, loadEmailSuggestions]);

    // Auto-populate employee info when an email is selected.
    const onEmailChange = async (value: string) => {
        setEmail(value);
        setSelectedInfo(EMPTY_INFO);

        if (!value) return;

        try {
            const qs = new URLSearchParams({ email: value });
            if (departmentId) qs.set('department_id', departmentId);

            const res = await fetch(
                `/super-admin/employees/lookup?${qs.toString()}`,
                {
                    headers: { Accept: 'application/json' },
                    credentials: 'same-origin',
                },
            );
            const data = await res.json();

            if (data.found && data.employee) {
                const emp: Employee = data.employee;
                setSelectedInfo({
                    name: emp.name,
                    status: emp.status,
                    role: emp.role,
                    department: emp.department,
                    memberships: emp.memberships ?? [],
                });
            } else if (data.reason === 'email_not_in_department') {
                // invalid combination → clear invalid value
                setEmail('');
                toast.error(
                    'That email does not belong to the selected department.',
                );
            }
        } catch {
            // ignore; backend re-validates on submit
        }
    };

    const applyFilters = () => {
        setPage(1);
        setApplied({ department_id: departmentId, email, status });
    };

    const resetFilters = () => {
        setDepartmentId('');
        setEmail('');
        setStatus('');
        setSelectedInfo(EMPTY_INFO);
        setPage(1);
        setApplied({ department_id: '', email: '', status: '' });
    };

    const refresh = () => void fetchList(applied, page);

    const runAction = (
        url: string,
        method: 'post' | 'delete' = 'post',
        data: Record<string, string> = {},
    ) => {
        if (method === 'delete') {
            router.delete(url, {
                preserveScroll: true,
                onSuccess: refresh,
                onError: () => toast.error('Action failed.'),
            });
        } else {
            router.post(url, data, {
                preserveScroll: true,
                onSuccess: refresh,
                onError: () => toast.error('Action failed.'),
            });
        }
    };

    const departmentOptions: SearchableOption[] = [
        { value: '', label: 'All Departments' },
        ...departments.map((d) => ({
            value: String(d.id),
            label: d.name,
            description: d.code ?? undefined,
        })),
    ];

    const selectedDepartment = departments.find(
        (d) => String(d.id) === departmentId,
    );

    return (
        <Card className="rounded-2xl border-slate-200 shadow-sm">
            <CardHeader>
                <CardTitle className="text-base text-slate-900">
                    Employee Management
                </CardTitle>
                <p className="text-sm text-slate-500">
                    Search, view, edit, activate, deactivate, and delete
                    employees across all departments.
                </p>
            </CardHeader>
            <CardContent className="space-y-4">
                {/* filters */}
                <div className="flex flex-wrap items-end gap-3">
                    <div className="grid w-56 gap-1">
                        <label className="text-sm font-medium text-slate-700">
                            Department
                        </label>
                        <SearchableSelect
                            aria-label="Department"
                            value={departmentId}
                            onChange={(v) => {
                                setDepartmentId(v);
                                setEmail('');
                                setSelectedInfo(EMPTY_INFO);
                            }}
                            options={departmentOptions}
                            placeholder="All Departments"
                            searchPlaceholder="Search departments…"
                        />
                    </div>
                    <div className="grid w-64 gap-1">
                        <label className="text-sm font-medium text-slate-700">
                            Employee Email
                        </label>
                        <SearchableSelect
                            aria-label="Employee Email"
                            value={email}
                            onChange={(v) => void onEmailChange(v)}
                            onSearch={(term) =>
                                void loadEmailSuggestions(term, departmentId)
                            }
                            options={emailOptions}
                            placeholder="All"
                            searchPlaceholder="Search email…"
                        />
                    </div>
                    <div className="grid w-40 gap-1">
                        <label className="text-sm font-medium text-slate-700">
                            Status
                        </label>
                        <select
                            className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm"
                            value={status}
                            onChange={(e) => setStatus(e.target.value)}
                        >
                            <option value="">All</option>
                            <option value="active">Active</option>
                            <option value="inactive">Inactive</option>
                        </select>
                    </div>
                    <Button
                        type="button"
                        className="bg-blue-600 hover:bg-blue-700"
                        onClick={applyFilters}
                    >
                        Filter
                    </Button>
                    <Button
                        type="button"
                        variant="outline"
                        onClick={resetFilters}
                    >
                        Reset / Clear Filters
                    </Button>
                </div>

                {/* auto-populated employee info */}
                {selectedInfo.name ? (
                    <div className="rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-sm">
                        <span className="font-medium text-slate-900">
                            {selectedInfo.name}
                        </span>
                        {' · '}
                        <span className="text-slate-600">
                            {selectedInfo.role ?? 'No role'}
                        </span>
                        {' · '}
                        <Badge
                            variant="outline"
                            className={
                                selectedInfo.status === 'active'
                                    ? 'border-green-200 bg-green-50 text-green-600'
                                    : 'border-slate-200 bg-slate-50 text-slate-500'
                            }
                        >
                            {selectedInfo.status}
                        </Badge>
                        {' · '}
                        <span className="text-slate-600">
                            {selectedDepartment?.name ??
                                selectedInfo.department ??
                                'No department'}
                        </span>
                        {selectedInfo.memberships.length > 1 ? (
                            <span className="ml-1 text-xs text-slate-500">
                                (+{selectedInfo.memberships.length - 1} more
                                department
                                {selectedInfo.memberships.length - 1 === 1
                                    ? ''
                                    : 's'}
                                )
                            </span>
                        ) : null}
                    </div>
                ) : null}

                {/* table */}
                {loading ? (
                    <p className="py-6 text-center text-sm text-slate-500">
                        Loading…
                    </p>
                ) : error ? (
                    <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-3 text-sm text-red-600">
                        {error}
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="ml-2"
                            onClick={refresh}
                        >
                            Retry
                        </Button>
                    </div>
                ) : list.data.length === 0 ? (
                    <p className="py-6 text-center text-sm text-slate-500">
                        No employees found matching the selected filters.
                    </p>
                ) : (
                    <div className="overflow-x-auto rounded-lg border border-slate-200">
                        <table className="w-full text-sm">
                            <thead className="bg-slate-50 text-left text-xs text-slate-500 uppercase">
                                <tr>
                                    <th className="px-3 py-2 font-medium">
                                        Employee Name
                                    </th>
                                    <th className="px-3 py-2 font-medium">
                                        Email
                                    </th>
                                    <th className="px-3 py-2 font-medium">
                                        Department
                                    </th>
                                    <th className="px-3 py-2 font-medium">
                                        Role
                                    </th>
                                    <th className="px-3 py-2 font-medium">
                                        Status
                                    </th>
                                    <th className="px-3 py-2 font-medium">
                                        Created Date
                                    </th>
                                    <th className="px-3 py-2 font-medium">
                                        Actions
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {list.data.map((emp) => (
                                    <tr
                                        key={emp.id}
                                        className="border-t border-slate-100 hover:bg-slate-50"
                                    >
                                        <td className="px-3 py-2 font-medium text-slate-800">
                                            {emp.name}
                                        </td>
                                        <td className="px-3 py-2 text-slate-600">
                                            {emp.email}
                                        </td>
                                        <td className="px-3 py-2 text-slate-600">
                                            {emp.memberships.length <= 1
                                                ? (emp.memberships[0]
                                                      ?.department ?? '—')
                                                : `${emp.memberships[0]?.department ?? ''} +${emp.memberships.length - 1}`}
                                        </td>
                                        <td className="px-3 py-2 text-slate-600">
                                            {emp.role ?? '—'}
                                        </td>
                                        <td className="px-3 py-2">
                                            <Badge
                                                variant="outline"
                                                className={
                                                    emp.status === 'active'
                                                        ? 'border-green-200 bg-green-50 text-green-600'
                                                        : 'border-slate-200 bg-slate-50 text-slate-500'
                                                }
                                            >
                                                {emp.status}
                                            </Badge>
                                        </td>
                                        <td className="px-3 py-2 text-slate-500">
                                            {emp.createdAt
                                                ? new Date(
                                                      emp.createdAt,
                                                  ).toLocaleDateString()
                                                : '—'}
                                        </td>
                                        <td className="px-3 py-2">
                                            <div className="flex flex-wrap gap-1">
                                                <Button
                                                    asChild
                                                    variant="outline"
                                                    size="sm"
                                                >
                                                    <Link
                                                        href={`/super-admin/employees/${emp.id}`}
                                                    >
                                                        View
                                                    </Link>
                                                </Button>
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => {
                                                        setEditTarget(emp);
                                                        setEditName(emp.name);
                                                        setEditEmail(emp.email);
                                                        setEditError(null);
                                                    }}
                                                >
                                                    Edit
                                                </Button>
                                                {emp.status === 'active' ? (
                                                    <Button
                                                        variant="outline"
                                                        size="sm"
                                                        onClick={() =>
                                                            setDeactivateTarget(
                                                                emp,
                                                            )
                                                        }
                                                    >
                                                        Deactivate
                                                    </Button>
                                                ) : (
                                                    <Button
                                                        variant="outline"
                                                        size="sm"
                                                        onClick={() =>
                                                            runAction(
                                                                `/super-admin/employees/${emp.id}/activate`,
                                                            )
                                                        }
                                                    >
                                                        Activate
                                                    </Button>
                                                )}
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    className="border-red-200 text-red-600 hover:bg-red-50"
                                                    onClick={() =>
                                                        setDeleteTarget(emp)
                                                    }
                                                    disabled={
                                                        emp.is_department_admin
                                                    }
                                                >
                                                    Delete
                                                </Button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}

                {/* pagination */}
                <div className="flex items-center justify-between text-sm text-slate-500">
                    <span>
                        Page {list.current_page} of {list.last_page} ·{' '}
                        {list.total} total
                    </span>
                    <div className="space-x-2">
                        <Button
                            variant="outline"
                            size="sm"
                            disabled={list.current_page <= 1}
                            onClick={() => setPage((p) => p - 1)}
                        >
                            Previous
                        </Button>
                        <Button
                            variant="outline"
                            size="sm"
                            disabled={list.current_page >= list.last_page}
                            onClick={() => setPage((p) => p + 1)}
                        >
                            Next
                        </Button>
                    </div>
                </div>
            </CardContent>

            {/* Deactivate confirmation */}
            <ConfirmationModal
                open={!!deactivateTarget}
                onOpenChange={(v) => !v && setDeactivateTarget(null)}
                title="Deactivate employee?"
                description={`Deactivate ${deactivateTarget?.name ?? ''} (${deactivateTarget?.email ?? ''})? Their department membership and other employees are unaffected.`}
                confirmLabel="Deactivate"
                destructive
                onConfirm={() => {
                    if (deactivateTarget)
                        runAction(
                            `/super-admin/employees/${deactivateTarget.id}/deactivate`,
                        );
                    setDeactivateTarget(null);
                }}
            />

            {/* Delete confirmation (employee; protects admins) */}
            <ConfirmationModal
                open={!!deleteTarget}
                onOpenChange={(v) => !v && setDeleteTarget(null)}
                title="Delete employee?"
                description={`Permanently delete ${deleteTarget?.name ?? ''} (${deleteTarget?.email ?? ''})? Department Admins/Super Admins are protected; other employees, departments, and history are preserved. This is recorded in the audit log.`}
                confirmLabel="Delete"
                destructive
                onConfirm={() => {
                    if (deleteTarget)
                        runAction(
                            `/super-admin/employees/${deleteTarget.id}`,
                            'delete',
                        );
                    setDeleteTarget(null);
                }}
            />

            {/* Edit employee */}
            <ConfirmationModal
                open={!!editTarget}
                onOpenChange={(v) => !v && setEditTarget(null)}
                title="Edit employee"
                confirmLabel="Save"
                onConfirm={() => {
                    if (!editTarget) return;
                    router.put(
                        `/super-admin/employees/${editTarget.id}`,
                        { name: editName, email: editEmail },
                        {
                            preserveScroll: true,
                            onSuccess: () => {
                                setEditTarget(null);
                                refresh();
                            },
                            onError: (errs) =>
                                setEditError(
                                    Object.values(errs)[0] ?? 'Could not save.',
                                ),
                        },
                    );
                }}
            >
                <div className="grid gap-3">
                    <div className="grid gap-1">
                        <label className="text-sm font-medium text-slate-700">
                            Name
                        </label>
                        <Input
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="border-slate-300"
                        />
                    </div>
                    <div className="grid gap-1">
                        <label className="text-sm font-medium text-slate-700">
                            Email
                        </label>
                        <Input
                            value={editEmail}
                            onChange={(e) => setEditEmail(e.target.value)}
                            className="border-slate-300"
                        />
                    </div>
                    {editError ? (
                        <p className="text-sm text-red-600">{editError}</p>
                    ) : null}
                </div>
            </ConfirmationModal>
        </Card>
    );
}
