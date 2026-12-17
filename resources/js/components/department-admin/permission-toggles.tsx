import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

type Permission = {
    key: string;
    label: string;
    description: string;
    allowed: boolean;
    departmentEnabled: boolean;
    lockedBySuperAdmin: boolean;
};

const xsrf = () =>
    decodeURIComponent(document.cookie.match(/XSRF-TOKEN=([^;]+)/)?.[1] ?? '');

/** One employee's features, each with an on/off switch that saves at once. */
export function PermissionToggles({ employeeId: id }: { employeeId: number }) {
    const [rows, setRows] = useState<Permission[] | null>(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState('');
    const url = `/department-admin/employees/${id}/permissions`;

    useEffect(() => {
        setRows(null);
        setError('');

        let current = true;
        fetch(`/department-admin/employees/${id}/permissions`, {
            headers: { Accept: 'application/json' },
        })
            .then((response) =>
                response.ok ? response.json() : Promise.reject(),
            )
            .then((data) => current && setRows(data.permissions))
            .catch(
                () => current && setError('Could not load the permissions.'),
            );

        return () => {
            current = false;
        };
    }, [id]);

    const change = async (row: Permission) => {
        setBusy(row.key);
        setError('');

        const response = await fetch(url, {
            method: 'PUT',
            headers: {
                Accept: 'application/json',
                'Content-Type': 'application/json',
                'X-XSRF-TOKEN': xsrf(),
            },
            body: JSON.stringify({ feature: row.key, allowed: !row.allowed }),
        }).catch(() => null);

        if (response?.ok) {
            setRows(
                (list) =>
                    list?.map((item) =>
                        item.key === row.key
                            ? { ...item, allowed: !row.allowed }
                            : item,
                    ) ?? null,
            );
        } else {
            setError('The change was not saved.');
        }

        setBusy('');
    };

    return (
        <>
            {error && <p className="text-sm text-red-600">{error}</p>}
            {rows === null && !error && (
                <p className="text-sm text-slate-500">Loading…</p>
            )}
            <ul className="divide-y divide-slate-100 text-sm">
                {rows?.map((row) => {
                    const on = row.allowed && row.departmentEnabled;

                    return (
                        <li
                            key={row.key}
                            className="flex items-start justify-between gap-3 py-3"
                        >
                            <div className="min-w-0">
                                <p className="font-medium text-slate-800">
                                    {row.label}
                                </p>
                                <p className="text-slate-500">
                                    {row.description}
                                </p>
                                <p
                                    className={
                                        on ? 'text-green-700' : 'text-slate-400'
                                    }
                                >
                                    {!row.departmentEnabled
                                        ? 'Off for the whole department (set by Super Admin)'
                                        : row.lockedBySuperAdmin
                                          ? 'Revoked by Super Admin'
                                          : row.allowed
                                            ? 'Allowed'
                                            : 'Revoked'}
                                </p>
                            </div>
                            <button
                                type="button"
                                role="switch"
                                aria-checked={on}
                                aria-label={row.label}
                                disabled={
                                    busy !== '' ||
                                    !row.departmentEnabled ||
                                    row.lockedBySuperAdmin
                                }
                                onClick={() => change(row)}
                                className={cn(
                                    'relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-blue-500/30 disabled:cursor-not-allowed disabled:opacity-50',
                                    on ? 'bg-blue-600' : 'bg-slate-300',
                                )}
                            >
                                <span
                                    aria-hidden
                                    className={cn(
                                        'absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow-sm transition-transform',
                                        on && 'translate-x-5',
                                    )}
                                />
                            </button>
                        </li>
                    );
                })}
            </ul>
        </>
    );
}
