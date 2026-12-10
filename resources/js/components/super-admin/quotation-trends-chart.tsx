/**
 * Lightweight, dependency-free responsive chart for Monthly Quotation Trends.
 * Real data only; renders an explicit empty state when there is no series.
 * No chart library is installed, so this composes plain SVG (no new deps).
 */
export type TrendPoint = {
    month: string;
    label: string;
    created: number;
    approved: number;
};

export function QuotationTrendsChart({
    trends,
    hasQuotationData,
}: {
    trends: TrendPoint[];
    hasQuotationData: boolean;
}) {
    if (!hasQuotationData) {
        return (
            <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 text-center text-sm text-slate-500">
                Unavailable: this platform has no quotation table, so no real
                monthly volume can be shown.
            </div>
        );
    }

    if (trends.length === 0) {
        return (
            <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 text-center text-sm text-slate-500">
                No quotation data in the selected period.
            </div>
        );
    }

    const width = 640;
    const height = 240;
    const padX = 32;
    const padY = 24;
    const maxValue = Math.max(
        1,
        ...trends.map((t) => Math.max(t.created, t.approved)),
    );
    const innerW = width - padX * 2;
    const innerH = height - padY * 2;
    const step = trends.length > 1 ? innerW / (trends.length - 1) : innerW;

    const point = (value: number, index: number) => {
        const x = padX + step * index;
        const y = padY + innerH - (value / maxValue) * innerH;

        return { x, y };
    };

    const line = (key: 'created' | 'approved') =>
        trends
            .map((t, i) => {
                const { x, y } = point(t[key], i);

                return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
            })
            .join(' ');

    return (
        <div className="w-full">
            <div className="mb-3 flex items-center gap-4 text-xs text-slate-500">
                <span className="flex items-center gap-1.5">
                    <span
                        className="inline-block size-2.5 rounded-sm bg-blue-600"
                        aria-hidden
                    />
                    Created
                </span>
                <span className="flex items-center gap-1.5">
                    <span
                        className="inline-block size-2.5 rounded-sm bg-green-500"
                        aria-hidden
                    />
                    Approved
                </span>
            </div>
            <svg
                viewBox={`0 0 ${width} ${height}`}
                className="h-64 w-full"
                role="img"
                aria-label="Monthly quotation trends chart"
                preserveAspectRatio="none"
            >
                {[0, 0.25, 0.5, 0.75, 1].map((g) => {
                    const y = padY + innerH - g * innerH;

                    return (
                        <line
                            key={g}
                            x1={padX}
                            x2={width - padX}
                            y1={y}
                            y2={y}
                            stroke="#e2e8f0"
                            strokeWidth={1}
                        />
                    );
                })}
                <path
                    d={line('created')}
                    fill="none"
                    stroke="#2563eb"
                    strokeWidth={2}
                />
                <path
                    d={line('approved')}
                    fill="none"
                    stroke="#22c55e"
                    strokeWidth={2}
                />
                {trends.map((t, i) => {
                    const c = point(t.created, i);
                    const a = point(t.approved, i);

                    return (
                        <g key={t.month}>
                            <circle cx={c.x} cy={c.y} r={3} fill="#2563eb" />
                            <circle cx={a.x} cy={a.y} r={3} fill="#22c55e" />
                            <text
                                x={c.x}
                                y={height - 4}
                                textAnchor="middle"
                                fontSize={10}
                                fill="#64748b"
                            >
                                {t.label}
                            </text>
                        </g>
                    );
                })}
            </svg>
        </div>
    );
}
