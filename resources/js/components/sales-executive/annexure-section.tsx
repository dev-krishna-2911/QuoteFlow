import { Eye, Paperclip, Plus, Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
    AnnexurePreview,
    AnnexureUpload,
    annexureUrl,
    MAX_ANNEXURE_PAGES,
    pageCount,
    type LibraryAnnexure,
} from '@/components/sales-executive/annexure-library';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export { annexureUrl };

/**
 * Pages printed after the quotation: picked from the department's library by
 * name, or uploaded for this quotation only.
 */
export function AnnexureSection({
    pages,
    onChange,
    error,
}: {
    pages: number[];
    onChange: (pages: number[]) => void;
    error?: string;
}) {
    const [library, setLibrary] = useState<LibraryAnnexure[] | null>(null);
    const [failed, setFailed] = useState(false);
    const [search, setSearch] = useState('');
    const [listOpen, setListOpen] = useState(false);
    const [preview, setPreview] = useState<{
        name: string;
        pages: number[];
    } | null>(null);
    const [problem, setProblem] = useState<string | null>(null);

    useEffect(() => {
        let current = true;
        fetch('/sales-executive/annexures/list', {
            credentials: 'same-origin',
            headers: { Accept: 'application/json' },
        })
            .then((response) =>
                response.ok ? response.json() : Promise.reject(),
            )
            .then((data) => current && setLibrary(data.annexures))
            .catch(() => current && setFailed(true));

        return () => {
            current = false;
        };
    }, []);

    // Library entries whose pages are all attached; the rest were uploaded here.
    const chosen = (library ?? []).filter((entry) =>
        entry.pages.every((id) => pages.includes(id)),
    );
    const own = pages.filter(
        (id) => !chosen.some((entry) => entry.pages.includes(id)),
    );
    const matches = (library ?? []).filter((entry) =>
        entry.name.toLowerCase().includes(search.trim().toLowerCase()),
    );

    const add = (entry: LibraryAnnexure) => {
        const extra = entry.pages.filter((id) => !pages.includes(id));

        if (pages.length + extra.length > MAX_ANNEXURE_PAGES) {
            setProblem(
                `"${entry.name}" does not fit: a quotation takes ${MAX_ANNEXURE_PAGES} annexure pages.`,
            );

            return;
        }

        setProblem(null);
        setListOpen(false);
        setSearch('');
        onChange([...pages, ...extra]);
    };

    const remove = (ids: number[]) => {
        setProblem(null);
        onChange(pages.filter((id) => !ids.includes(id)));
    };

    return (
        <section
            id="quotation-annexure"
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
        >
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                <Paperclip className="size-4 text-blue-600" />
                Annexure
            </h2>
            <p className="text-sm text-slate-500">
                Attached at the back of the quotation, up to{' '}
                {MAX_ANNEXURE_PAGES} pages.
            </p>

            <div
                className="mt-3"
                onBlur={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget)) {
                        setListOpen(false);
                    }
                }}
            >
                <div className="relative">
                    <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
                    <Input
                        aria-label="Search annexures by name"
                        placeholder="Search saved annexures by name"
                        value={search}
                        onFocus={() => setListOpen(true)}
                        onClick={() => setListOpen(true)}
                        onChange={(event) => {
                            setSearch(event.target.value);
                            setListOpen(true);
                        }}
                        onKeyDown={(event) => {
                            if (event.key === 'Enter') {
                                event.preventDefault();
                            }

                            if (event.key === 'Escape') {
                                setListOpen(false);
                            }
                        }}
                        className="h-11 border-slate-300 pl-9"
                    />
                </div>
                {listOpen && (
                    <ul className="mt-1 max-h-60 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-sm">
                        {matches.map((entry) => {
                            const added = chosen.includes(entry);

                            return (
                                <li
                                    key={entry.id}
                                    className="flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 text-sm last:border-0"
                                >
                                    <span className="min-w-0">
                                        <span className="block truncate font-medium text-slate-900">
                                            {entry.name}
                                        </span>
                                        <span className="text-xs text-slate-500">
                                            {pageCount(entry.pages.length)}
                                        </span>
                                    </span>
                                    <span className="flex shrink-0 gap-1">
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="ghost"
                                            onClick={() => setPreview(entry)}
                                        >
                                            <Eye className="size-4" />
                                            View
                                        </Button>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            disabled={added}
                                            onClick={() => add(entry)}
                                        >
                                            <Plus className="size-4" />
                                            {added ? 'Added' : 'Add'}
                                        </Button>
                                    </span>
                                </li>
                            );
                        })}
                        {matches.length === 0 && (
                            <li className="px-3 py-3 text-sm text-slate-500">
                                {failed
                                    ? 'The saved annexures could not be loaded.'
                                    : library === null
                                      ? 'Loading…'
                                      : library.length === 0
                                        ? 'No saved annexure yet. Add them under Manage Quotations, Annexures.'
                                        : 'No annexure has that name.'}
                            </li>
                        )}
                    </ul>
                )}
            </div>

            {(problem ?? error) && (
                <p role="alert" className="mt-3 text-sm text-red-600">
                    {problem ?? error}
                </p>
            )}

            {chosen.length > 0 && (
                <ul className="mt-3 space-y-2">
                    {chosen.map((entry) => (
                        <li
                            key={entry.id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
                        >
                            <span className="min-w-0 truncate font-medium text-slate-900">
                                {entry.name}{' '}
                                <span className="font-normal text-slate-500">
                                    · {pageCount(entry.pages.length)}
                                </span>
                            </span>
                            <span className="flex shrink-0 gap-1">
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => setPreview(entry)}
                                >
                                    <Eye className="size-4" />
                                    View
                                </Button>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    className="text-red-600 hover:text-red-700"
                                    onClick={() => remove(entry.pages)}
                                >
                                    <X className="size-4" />
                                    Remove
                                </Button>
                            </span>
                        </li>
                    ))}
                </ul>
            )}

            {own.length > 0 && (
                <ul className="mt-4 flex flex-wrap gap-3">
                    {own.map((id, index) => (
                        <li key={id} className="relative">
                            <button
                                type="button"
                                aria-label={`View uploaded page ${index + 1}`}
                                onClick={() =>
                                    setPreview({
                                        name: 'Uploaded pages',
                                        pages: own,
                                    })
                                }
                            >
                                <img
                                    src={annexureUrl(id)}
                                    alt={`Annexure page ${index + 1}`}
                                    className="h-32 rounded-lg border border-slate-200 bg-white"
                                />
                            </button>
                            <span className="block text-center text-xs text-slate-500">
                                Page {index + 1}
                            </span>
                            <button
                                type="button"
                                aria-label={`Remove annexure page ${index + 1}`}
                                onClick={() => remove([id])}
                                className="absolute -top-2 -right-2 flex size-6 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm hover:text-red-600"
                            >
                                <X className="size-3.5" />
                            </button>
                        </li>
                    ))}
                </ul>
            )}

            <div className="mt-3">
                <AnnexureUpload
                    label="Upload for this quotation only"
                    room={MAX_ANNEXURE_PAGES - pages.length}
                    onUploaded={(added) => onChange([...pages, ...added])}
                />
            </div>

            <AnnexurePreview
                annexure={preview}
                onClose={() => setPreview(null)}
            />
        </section>
    );
}
