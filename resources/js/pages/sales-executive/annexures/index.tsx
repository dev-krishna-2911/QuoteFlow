import { Head, router, useForm } from '@inertiajs/react';
import { Eye, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
    AnnexurePreview,
    AnnexureUpload,
    MAX_ANNEXURE_PAGES,
    pageCount,
    type LibraryAnnexure,
} from '@/components/sales-executive/annexure-library';
import { SalesManageTabs } from '@/components/sales-executive/manage-tabs';
import { Button } from '@/components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export default function Annexures({
    annexures,
    canManage,
}: {
    annexures: LibraryAnnexure[];
    canManage: boolean;
}) {
    const form = useForm<{ name: string; pages: number[] }>({
        name: '',
        pages: [],
    });
    const [search, setSearch] = useState('');
    const [preview, setPreview] = useState<{
        name: string;
        pages: number[];
    } | null>(null);
    const shown = annexures.filter((entry) =>
        entry.name.toLowerCase().includes(search.trim().toLowerCase()),
    );

    return (
        <>
            <Head title="Annexures" />
            <div className="flex flex-col gap-6">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                        Annexures
                    </h1>
                    <p className="mt-1 text-sm text-slate-500">
                        Save documents here once, then add them to any quotation
                        by name.
                    </p>
                </div>

                <SalesManageTabs />

                {canManage && (
                    <Card className="rounded-2xl border-slate-200 shadow-sm">
                        <CardHeader>
                            <CardTitle className="text-base text-slate-900">
                                Add an annexure
                            </CardTitle>
                            <CardDescription>
                                A PDF or picture, up to {MAX_ANNEXURE_PAGES}{' '}
                                pages.
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <form
                                className="space-y-3"
                                onSubmit={(event) => {
                                    event.preventDefault();
                                    form.post('/sales-executive/annexures', {
                                        preserveScroll: true,
                                        onSuccess: () => form.reset(),
                                    });
                                }}
                            >
                                <AnnexureUpload
                                    label={
                                        form.data.pages.length
                                            ? 'Choose another file'
                                            : 'Choose file'
                                    }
                                    room={MAX_ANNEXURE_PAGES}
                                    onUploaded={(pages, fileName) =>
                                        form.setData((data) => ({
                                            name: data.name || fileName,
                                            pages,
                                        }))
                                    }
                                />
                                {form.data.pages.length > 0 && (
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        onClick={() =>
                                            setPreview({
                                                name:
                                                    form.data.name ||
                                                    'New annexure',
                                                pages: form.data.pages,
                                            })
                                        }
                                    >
                                        <Eye className="size-4" />
                                        View {pageCount(form.data.pages.length)}
                                    </Button>
                                )}
                                <div className="max-w-md">
                                    <Label htmlFor="annexure_name">Name</Label>
                                    <Input
                                        id="annexure_name"
                                        maxLength={120}
                                        value={form.data.name}
                                        onChange={(event) =>
                                            form.setData(
                                                'name',
                                                event.target.value,
                                            )
                                        }
                                        placeholder="e.g. Warranty policy"
                                        className="mt-1 border-slate-300"
                                    />
                                </div>
                                {(form.errors.name ?? form.errors.pages) && (
                                    <p className="text-sm text-red-600">
                                        {form.errors.name ?? form.errors.pages}
                                    </p>
                                )}
                                <Button
                                    type="submit"
                                    className="bg-blue-600 hover:bg-blue-700"
                                    disabled={
                                        form.processing ||
                                        form.data.pages.length === 0 ||
                                        form.data.name.trim() === ''
                                    }
                                >
                                    Save to library
                                </Button>
                            </form>
                        </CardContent>
                    </Card>
                )}

                <Card className="rounded-2xl border-slate-200 shadow-sm">
                    <CardContent className="space-y-3 pt-6">
                        <Input
                            aria-label="Search annexures by name"
                            placeholder="Search by name"
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                            className="max-w-sm border-slate-300"
                        />
                        {shown.length === 0 ? (
                            <p className="text-sm text-slate-500">
                                {annexures.length === 0
                                    ? 'No annexure saved yet.'
                                    : 'No annexure has that name.'}
                            </p>
                        ) : (
                            <ul className="divide-y divide-slate-100">
                                {shown.map((entry) => (
                                    <li
                                        key={entry.id}
                                        className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
                                    >
                                        <span className="min-w-0">
                                            <span className="block truncate font-medium text-slate-900">
                                                {entry.name}
                                            </span>
                                            <span className="text-xs text-slate-500">
                                                {pageCount(entry.pages.length)}
                                                {entry.author
                                                    ? ` · added by ${entry.author}`
                                                    : ''}
                                            </span>
                                        </span>
                                        <span className="flex gap-2">
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                onClick={() =>
                                                    setPreview(entry)
                                                }
                                            >
                                                <Eye className="size-4" />
                                                View
                                            </Button>
                                            {entry.can_delete && (
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    className="text-red-600 hover:text-red-700"
                                                    onClick={() => {
                                                        if (
                                                            window.confirm(
                                                                `Delete "${entry.name}" from the library? Quotations that already use it keep their pages.`,
                                                            )
                                                        ) {
                                                            router.delete(
                                                                `/sales-executive/annexures/${entry.id}`,
                                                                {
                                                                    preserveScroll: true,
                                                                },
                                                            );
                                                        }
                                                    }}
                                                >
                                                    <Trash2 className="size-4" />
                                                    Delete
                                                </Button>
                                            )}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </CardContent>
                </Card>
            </div>
            <AnnexurePreview
                annexure={preview}
                onClose={() => setPreview(null)}
            />
        </>
    );
}
