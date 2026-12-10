---
paths:
    - 'resources/js/**'
    - 'resources/css/**'
---

# Rule: Always use the saved QuoteFlow dark-split frontend theme

**Scope:** ALL frontend work in this app (every page, layout, component, empty state, auth screen).
**User instruction (standing):** "for frontend always use this theme save this UI idea."

When building or restyling any frontend UI, apply the theme below. Do not invent a new palette,
a different shell, or another component library. Keep this app's stack: **Inertia v3 + React 19 +
TypeScript + Tailwind CSS v4 + shadcn/ui ("new-york", `@/components/ui`, `cn()` from `@/lib/utils`)

- lucide-react**, `@inertiajs/react`. Reuse vendored shadcn components before writing new ones.
  UI-only changes must never alter backend/auth/routing behavior.

**Reference implementation (canonical):** `resources/js/pages/auth/login.tsx` (QuoteFlow login,
UI-only redesign of Laravel Fortify login). Reusable pieces live in
`resources/js/components/quote-flow-logo.tsx`, `passkey-verify.tsx`, `text-link.tsx`, `input-error.tsx`
and `resources/js/components/ui/*`. A standalone copy-paste prompt version of this UI was produced
for the login page; this rule generalizes it to every screen.

---

## 1. Brand

- Product name **QuoteFlow**; subtitle/tagline style `"My Quotation Platform"` where a brand block is shown.
- `QuoteFlowLogo`: 40×40 SVG `viewBox="0 0 40 40"`, `aria-hidden`, rounded square `rx=11` fill **#2563EB**,
  white ring `circle cx=19 cy=19 r=8 fill=none stroke=#FFFFFF stroke-width=3`,
  white round-cap tail `line 23.5,23.5 → 29,29 stroke=#FFFFFF stroke-width=3 stroke-linecap=round`. Size `size-9`.
- Brand wordmark `text-base leading-tight font-semibold text-white`; subtitle `text-xs text-slate-400`.

## 2. Palette (exact Tailwind v4 utilities — use these, no custom hexes except where listed)

| Role                          | Value                                                                                                                                                        |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Page shell background         | `bg-[#0b0e14]` (dark charcoal)                                                                                                                               |
| Side / brand panel background | `bg-[#0d1829]` (navy)                                                                                                                                        |
| Content background            | `bg-slate-100` (light)                                                                                                                                       |
| Card background               | `bg-white`, border `border-slate-200`, `rounded-2xl`, `shadow-sm`                                                                                            |
| Primary accent                | **blue-600**; hover `blue-700`; ring `blue-500/30`–`blue-500/40`; focus border `border-blue-500`; checked `bg-blue-600 border-blue-600`; logo fill `#2563EB` |
| Blue glow decoration          | `bg-blue-600/10 blur-3xl` rounded blob, `aria-hidden`                                                                                                        |
| Text on dark                  | `text-white`, `text-slate-300`, `text-slate-400`                                                                                                             |
| Headings on light             | `text-slate-900`                                                                                                                                             |
| Body / labels                 | `text-slate-700`, `text-slate-600`, `text-slate-500`                                                                                                         |
| Placeholder / icons           | `text-slate-400`                                                                                                                                             |
| Errors                        | `text-red-600 dark:text-red-400` (`InputError`)                                                                                                              |
| Success banner                | `border-green-200 bg-green-50 text-green-600`                                                                                                                |
| Hairlines                     | `border-white/10` on dark shell; `border-slate-200` on light; `border-slate-300` on inputs                                                                   |
| Shadows                       | `shadow-2xl shadow-black/40` on outer card; `shadow-sm` on inner cards; `shadow-xs` on primary button                                                        |

Typography: app font (Instrument Sans via Bunny in this app); `font-semibold` headings,
`tracking-tight`, `text-balance` on big headings; relaxed `leading-relaxed` body; no extra fonts.

## 3. Signature shells (reuse these structures)

### A. Full-screen auth/shell

```
relative flex min-h-svh w-full items-center justify-center overflow-hidden bg-[#0b0e14] px-4 py-8 sm:px-6 lg:px-8
```

- decorative dotted grid (`aria-hidden`, `pointer-events-none absolute inset-0`):
  `backgroundImage: radial-gradient(rgba(255,255,255,0.07) 1px, transparent 1px); backgroundSize: 22px 22px`
- content `relative z-10 w-full max-w-[1160px]`.

### B. Split two-panel card (default page skeleton)

Outer: `grid overflow-hidden rounded-2xl border border-white/10 shadow-2xl shadow-black/40 lg:grid-cols-[43fr_57fr]`

- Left `aside` (`relative flex flex-col bg-[#0d1829] p-7 text-white sm:p-9 lg:p-10`): brand block top;
  optional glow `pointer-events-none absolute -top-24 -left-24 size-72 rounded-full bg-blue-600/10 blur-3xl`;
  heading `text-3xl leading-tight font-semibold tracking-tight text-balance text-white` + `mt-4 text-sm
  leading-relaxed text-slate-300`; hero content `hidden lg:block` (mobile keeps brand header only).
- Right `section` (`flex items-center justify-center bg-slate-100 px-5 py-10 sm:px-8 lg:px-10`): content inside
  inner `flex w-full max-w-[350px] flex-col items-center` (widen `max-w-*` for dense screens as needed).

### C. White card

`w-full rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7`; centered header `mb-6 text-center`:
title `text-2xl font-semibold tracking-tight text-slate-900`, subtitle `mt-1.5 text-sm leading-relaxed text-slate-500`;
optional footer note below card `mt-4 text-center text-xs text-slate-500`.

## 4. Controls (match login reference exactly)

- Shared input class: `h-11 border-slate-300 bg-white text-slate-900 placeholder:text-slate-400
  focus-visible:border-blue-500 focus-visible:ring-blue-500/30`. Labels `text-slate-700`, fields `grid gap-2`.
- Iconed inputs: leading lucide icon `pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2
  text-slate-400`, input `pl-9`; trailing action `absolute inset-y-0 right-0 ... px-3 text-slate-400
  hover:text-slate-600`, input `pr-10`. Examples: `Mail`, `Lock`, `KeyRound`, `Eye`/`EyeOff` toggle
  (type=button, `aria-label`, `aria-pressed`, `focus-visible:ring-[3px] focus-visible:ring-blue-500/30`).
- Primary button: shadcn `Button`, `h-11 w-full bg-blue-600 text-white shadow-xs transition-colors
  hover:bg-blue-700 focus-visible:ring-blue-500/40 disabled:opacity-60`, optional `Spinner` while `processing`,
  label + trailing `ArrowRight size-4`. Secondary: `variant="outline"` full width.
- Checkbox: shadcn `Checkbox`, `size-4 border-slate-300 data-[state=checked]:border-blue-600
  data-[state=checked]:bg-blue-600 data-[state=checked]:text-white`.
- Links: `TextLink`, `text-sm font-medium text-blue-600 no-underline hover:underline hover:decoration-current`
  (`whitespace-nowrap` for inline pairs); section separators `Separator` with `text-xs uppercase
  text-muted-foreground` label on `bg-background px-2`.
- Status banner (success): `rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-center text-sm
  font-medium text-green-600`; error text via `InputError`.
- Forms: `flex flex-col gap-5`; rows `flex items-center justify-between gap-3`; `grid gap-2` fields.

## 5. Accessibility & responsiveness (always)

- `aria-hidden` on decorative elements; `aria-invalid` + `aria-describedby` (ids `*-error`) on invalid inputs;
  `aria-label`/`aria-pressed` on icon-only buttons; correct `autoComplete`; sensible `tabIndex` order;
  `autoFocus` first field on auth forms. Render `null` for empty optional blocks.
- Mobile-first: shell `px-4`, panels `p-5/7`, hero `hidden lg:block`, split `lg:grid-cols-[43fr_57fr]`
  collapses to single column, `min-h-svh`, `text-balance`, `min-w-0` on brand text. `sm:`/`lg:` bumps only.

## 6. Applying this theme

- Compose existing shadcn primitives; use `cn()`. Follow existing page layout selection in `resources/js/app.tsx`
  (auth pages → `AuthLayout`, or `Login.layout = () => null` when a page renders its own full-screen shell;
  `settings/*` → `[AppLayout, SettingsLayout]`, else `AppLayout`). Prefer reusing `AuthSimpleLayout` /
  `AuthCardLayout` / `AuthSplitLayout` variants when the signature shells above don't fit.
- Shared `@/routes` / `@/actions` (Wayfinder), `@/hooks`, `@/types` conventions unchanged.
- Keep AGENTS.md rules (shadcn vendored, `@/` alias, Tailwind v4, React compiler, no new deps without approval).
- Saved reference: **`resources/js/pages/auth/login.tsx`** — when in doubt, match it.
