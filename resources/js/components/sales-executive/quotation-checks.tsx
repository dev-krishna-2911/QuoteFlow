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
    Icon: typeof XCircle;
}[] = [
    {
        level: 'block',
        title: 'Must fix before saving',
        tone: 'text-red-700',
        Icon: XCircle,
    },
    {
        level: 'send',
        title: 'Needed to send',
        tone: 'text-blue-800',
        Icon: Send,
    },
    {
        level: 'warn',
        title: 'Heads-up (never blocks)',
        tone: 'text-amber-800',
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
            aria-labelledby="quotation-checks-title"
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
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
                    {LEVELS.map(({ level, title, tone, Icon }) => {
                        const list = checks.filter(
                            (check) => check.level === level,
                        );

                        if (list.length === 0) {
                            return null;
                        }

                        return (
                            <div key={level}>
                                <p
                                    className={`text-xs font-semibold tracking-wide uppercase ${tone}`}
                                >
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
                                                className={`flex w-full items-start gap-2 rounded-md px-1.5 py-1 text-left text-sm ${tone} enabled:hover:bg-slate-50`}
                                            >
                                                <Icon className="mt-0.5 size-4 shrink-0" />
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
