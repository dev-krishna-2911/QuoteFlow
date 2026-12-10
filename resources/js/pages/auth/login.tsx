import { Form, Head, usePage } from '@inertiajs/react';
import { ArrowRight, Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { useState } from 'react';
import InputError from '@/components/input-error';
import PasskeyVerify from '@/components/passkey-verify';
import PlatformLogo from '@/components/platform-logo';
import TextLink from '@/components/text-link';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';
import { store } from '@/routes/login';
import { request } from '@/routes/password';

type Props = {
    status?: string;
    canResetPassword: boolean;
};

const INPUT_CLASS =
    'h-11 border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus-visible:border-blue-500 focus-visible:ring-blue-500/30';

/**
 * QuoteFlow login page.
 *
 * UI-only redesign. Authentication is unchanged: this renders the existing
 * Laravel Fortify form (POST /login, fields `email` / `password` / `remember`,
 * CSRF handled by Inertia, server-side validation + role-based redirects
 * untouched). Nothing here alters login behavior.
 */
export default function Login({ status, canResetPassword }: Props) {
    const [showPassword, setShowPassword] = useState(false);
    const { name: platformName } = usePage().props as { name?: string };

    return (
        <>
            <Head title="Welcome Back" />

            {/* Full-screen shell: dark charcoal background + subtle dotted grid */}
            <div className="relative flex min-h-svh w-full items-center justify-center overflow-hidden bg-[#0b0e14] px-4 py-8 sm:px-6 lg:px-8">
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    style={{
                        backgroundImage:
                            'radial-gradient(rgba(255, 255, 255, 0.07) 1px, transparent 1px)',
                        backgroundSize: '22px 22px',
                    }}
                />

                <div className="relative z-10 w-full max-w-[1160px]">
                    <div className="grid overflow-hidden rounded-2xl border border-white/10 shadow-2xl shadow-black/40 lg:grid-cols-[43fr_57fr]">
                        {/* ============ LEFT BRANDING PANEL ============ */}
                        <aside className="relative flex flex-col bg-[#0d1829] p-7 text-white sm:p-9 lg:p-10">
                            {/* subtle navy glow */}
                            <div
                                aria-hidden="true"
                                className="pointer-events-none absolute -top-24 -left-24 size-72 rounded-full bg-blue-600/10 blur-3xl"
                            />

                            {/* Top: logo + brand name + subtitle */}
                            <div className="relative z-10 flex items-center gap-3">
                                <PlatformLogo className="size-9" />
                                <div className="min-w-0">
                                    <p className="text-base leading-tight font-semibold text-white">
                                        {platformName || 'QuoteFlow'}
                                    </p>
                                    <p className="text-xs text-slate-400">
                                        My Quotation Platform
                                    </p>
                                </div>
                            </div>

                            {/* Main heading + supporting text */}
                            <div className="relative z-10 mt-10 hidden lg:block">
                                <h1 className="text-3xl leading-tight font-semibold tracking-tight text-balance text-white">
                                    Precision quoting for enterprise sales
                                    teams.
                                </h1>
                                <p className="mt-4 text-sm leading-relaxed text-slate-300">
                                    Centralize product catalogs, automate
                                    approval thresholds, and share trackable
                                    customer quotations from one unified
                                    workspace.
                                </p>
                            </div>
                        </aside>

                        {/* ============ RIGHT LOGIN PANEL ============ */}
                        <section className="flex items-center justify-center bg-slate-100 px-5 py-10 sm:px-8 lg:px-10">
                            <div className="flex w-full max-w-[350px] flex-col items-center">
                                {/* White login card */}
                                <div className="w-full rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7">
                                    <header className="mb-6 text-center">
                                        <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
                                            Welcome Back
                                        </h2>
                                        <p className="mt-1.5 text-sm leading-relaxed text-slate-500">
                                            Sign in to manage your quotations
                                            and business operations.
                                        </p>
                                    </header>

                                    {/* Existing passkey login (renders only when supported) */}
                                    <PasskeyVerify />

                                    {/* Laravel session status (e.g. password reset sent) */}
                                    {status && (
                                        <div className="mb-4 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-center text-sm font-medium text-green-600">
                                            {status}
                                        </div>
                                    )}

                                    {/*
                                      Existing Laravel Fortify form.
                                      Unchanged: action + method via store.form(),
                                      field names `email` / `password` / `remember`,
                                      CSRF via Inertia, server-side validation.
                                    */}
                                    <Form
                                        {...store.form()}
                                        resetOnSuccess={['password']}
                                        className="flex flex-col gap-5"
                                    >
                                        {({ processing, errors }) => (
                                            <>
                                                {/* Email Address */}
                                                <div className="grid gap-2">
                                                    <Label
                                                        htmlFor="email"
                                                        className="text-slate-700"
                                                    >
                                                        Email Address
                                                    </Label>
                                                    <div className="relative">
                                                        <Mail
                                                            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
                                                            aria-hidden="true"
                                                        />
                                                        <Input
                                                            id="email"
                                                            type="email"
                                                            name="email"
                                                            required
                                                            autoFocus
                                                            tabIndex={1}
                                                            autoComplete="email"
                                                            placeholder="Enter your email address"
                                                            className={`${INPUT_CLASS} pl-9`}
                                                            aria-invalid={
                                                                !!errors.email
                                                            }
                                                            aria-describedby={
                                                                errors.email
                                                                    ? 'email-error'
                                                                    : undefined
                                                            }
                                                        />
                                                    </div>
                                                    <InputError
                                                        id="email-error"
                                                        message={errors.email}
                                                    />
                                                </div>

                                                {/* Password */}
                                                <div className="grid gap-2">
                                                    <Label
                                                        htmlFor="password"
                                                        className="text-slate-700"
                                                    >
                                                        Password
                                                    </Label>
                                                    <div className="relative">
                                                        <Lock
                                                            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
                                                            aria-hidden="true"
                                                        />
                                                        <Input
                                                            id="password"
                                                            type={
                                                                showPassword
                                                                    ? 'text'
                                                                    : 'password'
                                                            }
                                                            name="password"
                                                            required
                                                            tabIndex={2}
                                                            autoComplete="current-password"
                                                            placeholder="Password"
                                                            className={`${INPUT_CLASS} pr-10 pl-9`}
                                                            aria-invalid={
                                                                !!errors.password
                                                            }
                                                            aria-describedby={
                                                                errors.password
                                                                    ? 'password-error'
                                                                    : undefined
                                                            }
                                                        />
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setShowPassword(
                                                                    (prev) =>
                                                                        !prev,
                                                                )
                                                            }
                                                            className="absolute inset-y-0 right-0 flex items-center rounded-r-md px-3 text-slate-400 transition-colors outline-none hover:text-slate-600 focus-visible:ring-[3px] focus-visible:ring-blue-500/30"
                                                            aria-label={
                                                                showPassword
                                                                    ? 'Hide password'
                                                                    : 'Show password'
                                                            }
                                                            aria-pressed={
                                                                showPassword
                                                            }
                                                        >
                                                            {showPassword ? (
                                                                <EyeOff
                                                                    className="size-4"
                                                                    aria-hidden="true"
                                                                />
                                                            ) : (
                                                                <Eye
                                                                    className="size-4"
                                                                    aria-hidden="true"
                                                                />
                                                            )}
                                                        </button>
                                                    </div>
                                                    <InputError
                                                        id="password-error"
                                                        message={
                                                            errors.password
                                                        }
                                                    />
                                                </div>

                                                {/* Remember me + Forgot password */}
                                                <div className="flex items-center justify-between gap-3">
                                                    <div className="flex items-center gap-2">
                                                        <Checkbox
                                                            id="remember"
                                                            name="remember"
                                                            tabIndex={3}
                                                            className="size-4 border-slate-300 data-[state=checked]:border-blue-600 data-[state=checked]:bg-blue-600 data-[state=checked]:text-white"
                                                        />
                                                        <Label
                                                            htmlFor="remember"
                                                            className="text-sm font-normal text-slate-600"
                                                        >
                                                            Remember me
                                                        </Label>
                                                    </div>
                                                    {canResetPassword && (
                                                        <TextLink
                                                            href={request()}
                                                            tabIndex={5}
                                                            className="text-sm font-medium whitespace-nowrap text-blue-600 no-underline hover:underline hover:decoration-current"
                                                        >
                                                            Forgot password
                                                        </TextLink>
                                                    )}
                                                </div>

                                                {/* Primary action */}
                                                <Button
                                                    type="submit"
                                                    tabIndex={4}
                                                    disabled={processing}
                                                    data-test="login-button"
                                                    className="h-11 w-full bg-blue-600 text-white shadow-xs transition-colors hover:bg-blue-700 focus-visible:ring-blue-500/40 disabled:opacity-60"
                                                >
                                                    {processing && <Spinner />}
                                                    <span>Sign In</span>
                                                    <ArrowRight
                                                        className="size-4"
                                                        aria-hidden="true"
                                                    />
                                                </Button>
                                            </>
                                        )}
                                    </Form>
                                </div>

                                {/* Below the login card */}
                                <p className="mt-4 text-center text-xs text-slate-500">
                                    Need access? Contact your Department Admin
                                    or Super Admin.
                                </p>
                            </div>
                        </section>
                    </div>
                </div>
            </div>
        </>
    );
}

// This page renders its own full-screen shell; disable the default auth layout wrapper.
Login.layout = () => null;
