import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import type { DepartmentOption } from '@/types/super-admin';

/**
 * Reusable filter bar. Every filter works independently; none are required.
 */
export function FeatureSearchFilters({
    search,
    onSearchChange,
    departments = [],
    departmentValue = '',
    onDepartmentChange,
    statusValue = '',
    onStatusChange,
    featureValue = '',
    onFeatureChange,
    features = [],
    onFilter,
    onReset,
    resetLabel = 'Reset filters',
    showStatus = false,
    showFeature = false,
    showDepartment = false,
    searchPlaceholder = 'Search…',
}: {
    search: string;
    onSearchChange: (value: string) => void;
    departments?: DepartmentOption[];
    departmentValue?: string;
    onDepartmentChange?: (value: string) => void;
    statusValue?: string;
    onStatusChange?: (value: string) => void;
    featureValue?: string;
    onFeatureChange?: (value: string) => void;
    features?: { key: string; label: string }[];
    onFilter: () => void;
    onReset: () => void;
    resetLabel?: string;
    showStatus?: boolean;
    showFeature?: boolean;
    showDepartment?: boolean;
    searchPlaceholder?: string;
}) {
    return (
        <form
            onSubmit={(e) => {
                e.preventDefault();
                onFilter();
            }}
            className="flex flex-wrap items-end gap-2"
        >
            <div className="grid min-w-[12rem] flex-1 gap-1">
                <label className="text-xs font-medium text-slate-600">
                    Search
                </label>
                <Input
                    value={search}
                    onChange={(e) => onSearchChange(e.target.value)}
                    placeholder={searchPlaceholder}
                    className="h-11 border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus-visible:border-blue-500 focus-visible:ring-blue-500/30"
                />
            </div>

            {showDepartment ? (
                <div className="grid gap-1">
                    <label className="text-xs font-medium text-slate-600">
                        Department
                    </label>
                    <Select
                        value={departmentValue || 'all'}
                        onValueChange={(v) =>
                            onDepartmentChange?.(v === 'all' ? '' : v)
                        }
                    >
                        <SelectTrigger className="h-11 w-44 border-slate-300 bg-white">
                            <SelectValue placeholder="All departments" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">All departments</SelectItem>
                            {departments.map((d) => (
                                <SelectItem key={d.id} value={String(d.id)}>
                                    {d.name}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>
            ) : null}

            {showStatus ? (
                <div className="grid gap-1">
                    <label className="text-xs font-medium text-slate-600">
                        Status
                    </label>
                    <Select
                        value={statusValue || 'all'}
                        onValueChange={(v) =>
                            onStatusChange?.(v === 'all' ? '' : v)
                        }
                    >
                        <SelectTrigger className="h-11 w-36 border-slate-300 bg-white">
                            <SelectValue placeholder="All" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">All</SelectItem>
                            <SelectItem value="active">Active</SelectItem>
                            <SelectItem value="inactive">Inactive</SelectItem>
                        </SelectContent>
                    </Select>
                </div>
            ) : null}

            {showFeature ? (
                <div className="grid gap-1">
                    <label className="text-xs font-medium text-slate-600">
                        Feature
                    </label>
                    <Select
                        value={featureValue || 'all'}
                        onValueChange={(v) =>
                            onFeatureChange?.(v === 'all' ? '' : v)
                        }
                    >
                        <SelectTrigger className="h-11 w-48 border-slate-300 bg-white">
                            <SelectValue placeholder="All features" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">All features</SelectItem>
                            {features.map((f) => (
                                <SelectItem key={f.key} value={f.key}>
                                    {f.label}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>
            ) : null}

            <Button
                type="submit"
                className="h-11 bg-blue-600 text-white shadow-xs hover:bg-blue-700"
            >
                Filter
            </Button>
            <Button
                type="button"
                variant="outline"
                className="h-11"
                onClick={onReset}
            >
                {resetLabel}
            </Button>
        </form>
    );
}
