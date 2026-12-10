export type TrendPoint = {
    month: string;
    label: string;
    created: number;
    accepted: number;
};

const WIDTH = 640;
const HEIGHT = 240;
const PAD_X = 36;
const PAD_Y = 24;

function points(values: number[], max: number): string {
    if (values.length === 0) {
        return '';
    }

    const step =
        values.length > 1 ? (WIDTH - PAD_X * 2) / (values.length - 1) : 0;

    return values
        .map((value, index) => {
            const x = PAD_X + step * index;
            const y =
                HEIGHT -
                PAD_Y -
                (max === 0 ? 0 : (value / max) * (HEIGHT - PAD_Y * 2));

            return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ');
}

/** Dependency-free SVG chart; real monthly data only. */
export function SalesTrendsChart({ trends }: { trends: TrendPoint[] }) {
    if (trends.length === 0) {
        return (
            <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-sm text-slate-500">
                No monthly quotation activity yet.
            </div>
        );
    }

    const created = trends.map((point) => point.created);
    const accepted = trends.map((point) => point.accepted);
    const max = Math.max(...created, ...accepted, 0);
    const createdPoints = points(created, max);
    const acceptedPoints = points(accepted, max);

    return (
        <div className="w-full">
            <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-slate-500">
                <span className="flex items-center gap-1.5">
                    <span className="h-2 w-4 rounded-full bg-blue-600" />
                    Created
                </span>
                <span className="flex items-center gap-1.5">
                    <span className="h-2 w-4 rounded-full bg-green-500" />
                    Accepted
                </span>
            </div>
            <div className="overflow-hidden">
                <svg
                    viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
                    role="img"
                    aria-label="Monthly quotation trends"
                    className="h-64 w-full"
                >
                    {[0, 0.25, 0.5, 0.75, 1].map((fraction) => {
                        const y = PAD_Y + (HEIGHT - PAD_Y * 2) * fraction;

                        return (
                            <line
                                key={fraction}
                                x1={PAD_X}
                                x2={WIDTH - PAD_X}
                                y1={y}
                                y2={y}
                                stroke="#e2e8f0"
                                strokeWidth="1"
                            />
                        );
                    })}

                    <polyline
                        points={createdPoints}
                        fill="none"
                        stroke="#2563eb"
                        strokeWidth="3"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    />
                    <polyline
                        points={acceptedPoints}
                        fill="none"
                        stroke="#22c55e"
                        strokeWidth="3"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    />

                    {created.map((value, index) => {
                        const x =
                            trends.length > 1
                                ? PAD_X +
                                  ((WIDTH - PAD_X * 2) / (trends.length - 1)) *
                                      index
                                : WIDTH / 2;
                        const y =
                            HEIGHT -
                            PAD_Y -
                            (max === 0
                                ? 0
                                : (value / max) * (HEIGHT - PAD_Y * 2));

                        return (
                            <circle
                                key={`created-${trends[index].month}`}
                                cx={x}
                                cy={y}
                                r="3.5"
                                fill="#2563eb"
                            />
                        );
                    })}

                    {accepted.map((value, index) => {
                        const x =
                            trends.length > 1
                                ? PAD_X +
                                  ((WIDTH - PAD_X * 2) / (trends.length - 1)) *
                                      index
                                : WIDTH / 2;
                        const y =
                            HEIGHT -
                            PAD_Y -
                            (max === 0
                                ? 0
                                : (value / max) * (HEIGHT - PAD_Y * 2));

                        return (
                            <circle
                                key={`accepted-${trends[index].month}`}
                                cx={x}
                                cy={y}
                                r="3.5"
                                fill="#22c55e"
                            />
                        );
                    })}

                    {trends.map((point, index) => {
                        const x =
                            trends.length > 1
                                ? PAD_X +
                                  ((WIDTH - PAD_X * 2) / (trends.length - 1)) *
                                      index
                                : WIDTH / 2;

                        return (
                            <text
                                key={point.month}
                                x={x}
                                y={HEIGHT - 4}
                                textAnchor="middle"
                                className="fill-slate-400"
                                fontSize="11"
                            >
                                {point.label}
                            </text>
                        );
                    })}
                </svg>
            </div>
            {max === 0 && (
                <p className="mt-2 text-center text-xs text-slate-400">
                    No quotation activity in the last six months.
                </p>
            )}
        </div>
    );
}
