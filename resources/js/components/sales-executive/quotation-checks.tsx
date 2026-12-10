import { AlertTriangle, CheckCircle2, Send, XCircle } from 'lucide-react';

export type QuotationCheck = {
    /** block: the server will refuse it. send: needed before sending. warn: never blocks. */
    level: 'block' | 'send' | 'warn';
    text: string;
    /** Element id to scroll to, or a line index. */
    target?: string | { line: number };
};

const LEVELS: {
    level: QuotationCheck['level'];
    title: string;
    tone: string;
    box: string;
    Icon: typeof XCircle;
}[] = [
    {
        level: 'block',
        title: 'Fix before submitting or sending:',
        tone: 'text-red-700',
        box: 'border-red-200 bg-red-50',
        Icon: XCircle,
    },
    {
        level: 'send',
        title: 'Needed before sending:',
        tone: 'text-blue-800',
        box: 'border-blue-200 bg-blue-50',
        Icon: Send,
    },
    {
        level: 'warn',
        title: 'Heads-up (not blocking):',
        tone: 'text-amber-800',
        box: 'border-amber-200 bg-amber-50',
        Icon: AlertTriangle,
    },
];

/**
 * Checks (P3.11): what stops saving or sending, and warnings that never
 * block. Each check links to its field. The server checks again on save.
 */
export function QuotationChecks({
    checks,
    onJump,
}: {
    checks: QuotationCheck[];
    onJump: (target: NonNullable<QuotationCheck['target']>) => void;
}) {
    return (
        <section
            id="quotation-checks"
            aria-labelledby="quotation-checks-title"
            className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
        >
            <h2
                id="quotation-checks-title"
                className="text-base font-semibold text-slate-900"
            >
                Checks
            </h2>
            {checks.length === 0 ? (
                <p className="mt-2 flex items-center gap-2 text-sm text-emerald-700">
                    <CheckCircle2 className="size-4" />
                    All checks pass.
                </p>
            ) : (
                <div className="mt-2 space-y-3">
                    {LEVELS.map(({ level, title, tone, box, Icon }) => {
                        const list = checks.filter(
                            (check) => check.level === level,
                        );

                        if (list.length === 0) {
                            return null;
                        }

                        return (
                            <div
                                key={level}
                                className={`rounded-xl border px-3 py-2.5 ${box}`}
                            >
                                <p
                                    className={`flex items-center gap-1.5 text-sm font-semibold ${tone}`}
                                >
                                    <Icon className="size-4" />
                                    {title}
                                </p>
                                <ul className="mt-1 space-y-1">
                                    {list.map((check, index) => (
                                        <li key={index}>
                                            <button
                                                type="button"
                                                disabled={!check.target}
                                                onClick={() =>
                                                    check.target &&
                                                    onJump(check.target)
                                                }
                                                className={`flex w-full items-start gap-2 rounded-md px-1.5 py-0.5 text-left text-sm ${tone} enabled:hover:underline`}
                                            >
                                                <span aria-hidden="true">
                                                    •
                                                </span>
                                                <span>{check.text}</span>
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        );
                    })}
                </div>
            )}
        </section>
    );
}
