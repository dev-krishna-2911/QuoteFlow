import type { SVGAttributes } from 'react';

/**
 * Simple professional QuoteFlow logo mark.
 * UI-only branding; no authentication relevance.
 */
export default function QuoteFlowLogo(props: SVGAttributes<SVGSVGElement>) {
    return (
        <svg
            viewBox="0 0 40 40"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
            {...props}
        >
            <rect width="40" height="40" rx="11" fill="#2563EB" />
            <circle
                cx="19"
                cy="19"
                r="8"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="3"
            />
            <line
                x1="23.5"
                y1="23.5"
                x2="29"
                y2="29"
                stroke="#FFFFFF"
                strokeWidth="3"
                strokeLinecap="round"
            />
        </svg>
    );
}
