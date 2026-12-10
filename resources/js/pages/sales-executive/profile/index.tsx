import { Head, Link, useForm } from '@inertiajs/react';
import {
    FileSignature,
    KeyRound,
    Mail,
    ShieldCheck,
    UserCircle,
} from 'lucide-react';
import { SalesPageHeading } from '@/components/sales-executive/page-heading';
import { SalesStatusBadge } from '@/components/sales-executive/status-badge';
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
import { formatDate } from '@/lib/format';

export default function ProfileIndex({
    profile,
    abilities,
}: {
    profile: {
        id: number;
        name: string;
        email: string;
        status: string;
        created_at: string | null;
        role: string | null;
        department: string;
        department_code: string | null;
        department_status: string;
        membership_status: string;
        quotation_count: number;
        accepted_count: number;
    };
    abilities: { update: boolean; quotationProfile?: boolean };
}) {
    const form = useForm({
        name: profile.name,
        email: profile.email,
    });

    const submit = () => {
        form.put('/sales-executive/profile', { preserveScroll: true });
    };

    return (
        <>
            <Head title="My Profile" />
            <div className="flex flex-col gap-6">
                <SalesPageHeading
                    title="My Profile"
                    description="Your account, role and department membership. Role and department are managed by administrators."
                />

                <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
                    <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
                        <CardHeader>
                            <CardTitle className="text-base text-slate-900">
                                Personal details
                            </CardTitle>
                            <CardDescription>
                                Only your name and email can be edited here.
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <form
                                className="grid gap-4 sm:grid-cols-2"
                                onSubmit={(event) => {
                                    event.preventDefault();
                                    submit();
                                }}
                            >
                                <div>
                                    <Label htmlFor="profile-name">Name</Label>
                                    <Input
                                        id="profile-name"
                                        value={form.data.name}
                                        onChange={(event) =>
                                            form.setData(
                                                'name',
                                                event.target.value,
                                            )
                                        }
                                        className="mt-1 h-11 border-slate-300"
                                        aria-invalid={Boolean(form.errors.name)}
                                        disabled={!abilities.update}
                                    />
                                    {form.errors.name && (
                                        <p className="mt-1 text-sm text-red-600">
                                            {form.errors.name}
                                        </p>
                                    )}
                                </div>
                                <div>
                                    <Label htmlFor="profile-email">Email</Label>
                                    <Input
                                        id="profile-email"
                                        type="email"
                                        value={form.data.email}
                                        onChange={(event) =>
                                            form.setData(
                                                'email',
                                                event.target.value,
                                            )
                                        }
                                        className="mt-1 h-11 border-slate-300"
                                        aria-invalid={Boolean(
                                            form.errors.email,
                                        )}
                                        disabled={!abilities.update}
                                    />
                                    {form.errors.email && (
                                        <p className="mt-1 text-sm text-red-600">
                                            {form.errors.email}
                                        </p>
                                    )}
                                </div>
                                {abilities.update && (
                                    <div className="sm:col-span-2">
                                        <Button
                                            type="submit"
                                            className="h-11 bg-blue-600 hover:bg-blue-700"
                                            disabled={form.processing}
                                        >
                                            Save changes
                                        </Button>
                                    </div>
                                )}
                            </form>
                        </CardContent>
                    </Card>

                    <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
                        <CardHeader>
                            <CardTitle className="text-base text-slate-900">
                                Account & access
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-3 text-sm">
                            <div className="flex items-center justify-between">
                                <span className="flex items-center gap-2 text-slate-500">
                                    <UserCircle className="size-4" />
                                    Account status
                                </span>
                                <SalesStatusBadge status={profile.status} />
                            </div>
                            <div className="flex items-center justify-between">
                                <span className="text-slate-500">Role</span>
                                <span className="font-medium text-slate-900">
                                    {profile.role ?? 'Sales Executive'}
                                </span>
                            </div>
                            <div className="flex items-center justify-between">
                                <span className="text-slate-500">
                                    Department
                                </span>
                                <span className="font-medium text-slate-900">
                                    {profile.department}
                                    {profile.department_code
                                        ? ` (${profile.department_code})`
                                        : ''}
                                </span>
                            </div>
                            <div className="flex items-center justify-between">
                                <span className="text-slate-500">
                                    Membership
                                </span>
                                <SalesStatusBadge
                                    status={profile.membership_status}
                                />
                            </div>
                            <div className="flex items-center justify-between">
                                <span className="text-slate-500">
                                    Department status
                                </span>
                                <SalesStatusBadge
                                    status={profile.department_status}
                                />
                            </div>
                            <div className="flex items-center justify-between">
                                <span className="text-slate-500">
                                    Member since
                                </span>
                                <span className="text-slate-700">
                                    {formatDate(profile.created_at)}
                                </span>
                            </div>
                        </CardContent>
                    </Card>

                    <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
                        <CardHeader>
                            <CardTitle className="text-base text-slate-900">
                                Your numbers
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="grid grid-cols-2 gap-4">
                            <div>
                                <p className="text-sm text-slate-500">
                                    Quotations created
                                </p>
                                <p className="text-2xl font-semibold text-slate-900">
                                    {profile.quotation_count}
                                </p>
                            </div>
                            <div>
                                <p className="text-sm text-slate-500">
                                    Accepted
                                </p>
                                <p className="text-2xl font-semibold text-green-600">
                                    {profile.accepted_count}
                                </p>
                            </div>
                        </CardContent>
                    </Card>

                    <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
                        <CardHeader>
                            <CardTitle className="text-base text-slate-900">
                                Security
                            </CardTitle>
                            <CardDescription>
                                Password changes use the existing security flow.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-2">
                            <Button
                                asChild
                                variant="outline"
                                className="h-10 w-full justify-start border-slate-300"
                            >
                                <Link href="/settings/security">
                                    <KeyRound className="size-4" />
                                    Change password
                                </Link>
                            </Button>
                            <Button
                                asChild
                                variant="ghost"
                                className="h-10 w-full justify-start text-slate-600"
                            >
                                <Link href="/settings/profile">
                                    <Mail className="size-4" />
                                    Account settings
                                </Link>
                            </Button>
                            <p className="flex items-start gap-2 pt-2 text-xs text-slate-400">
                                <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
                                Role, department and feature access cannot be
                                changed from this page.
                            </p>
                        </CardContent>
                    </Card>

                    <Card className="rounded-2xl border-slate-200 bg-white shadow-sm xl:col-start-2">
                        <CardHeader>
                            <CardTitle className="text-base text-slate-900">
                                Quotation details
                            </CardTitle>
                            <CardDescription>
                                What customers see on your quotations (name,
                                designation, contact, company, signature and
                                default terms) is kept apart from this login
                                account, in your quotation profile.
                            </CardDescription>
                        </CardHeader>
                        {abilities.quotationProfile && (
                            <CardContent>
                                <Button
                                    asChild
                                    variant="outline"
                                    className="h-10 w-full justify-start border-slate-300 bg-white text-slate-900"
                                >
                                    <Link href="/sales-executive/quotation-profile">
                                        <FileSignature className="size-4" />
                                        Edit quotation details
                                    </Link>
                                </Button>
                            </CardContent>
                        )}
                    </Card>
                </div>
            </div>
        </>
    );
}
