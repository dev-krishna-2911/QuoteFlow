import { Head, Link, useForm, usePoll } from '@inertiajs/react';
import {
    ApprovalRequests,
    type ApprovalRequest,
} from '@/components/department-admin/approval-requests';
import { Conversation, type Message } from '@/components/messages/conversation';
import { Button } from '@/components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { cn } from '@/lib/utils';

type Person = {
    id: number;
    name: string;
    unread: number;
    preview: string | null;
};

export default function DepartmentAdminMessages({
    department,
    approvals,
    people,
    selected,
    messages,
}: {
    department: { id: number; name: string };
    approvals: ApprovalRequest[];
    people: Person[];
    selected: { id: number; name: string } | null;
    messages: Message[];
}) {
    usePoll(15000, {
        only: ['approvals', 'people', 'messages', 'unreadMessages'],
    });
    const all = useForm({ body: '' });

    return (
        <>
            <Head title="Messages" />
            <div className="flex flex-col gap-6">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                        Messages
                    </h1>
                    <p className="mt-1 text-sm text-slate-500">
                        Conversations with the employees of {department.name}.
                    </p>
                </div>

                <ApprovalRequests rows={approvals} />

                <div className="grid gap-6 lg:grid-cols-[18rem_1fr]">
                    <Card className="rounded-2xl border-slate-200 shadow-sm">
                        <CardHeader>
                            <CardTitle className="text-base text-slate-900">
                                Employees
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="max-h-[30rem] space-y-1 overflow-y-auto">
                            {people.length === 0 && (
                                <p className="text-sm text-slate-500">
                                    No employees yet.
                                </p>
                            )}
                            {people.map((person) => (
                                <Link
                                    key={person.id}
                                    href={`/department-admin/messages?employee=${person.id}`}
                                    preserveScroll
                                    className={cn(
                                        'flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm hover:bg-slate-100',
                                        selected?.id === person.id &&
                                            'bg-blue-50',
                                    )}
                                >
                                    <span className="min-w-0">
                                        <span className="block truncate font-medium text-slate-800">
                                            {person.name}
                                        </span>
                                        <span className="block truncate text-xs text-slate-500">
                                            {person.preview ?? 'No messages'}
                                        </span>
                                    </span>
                                    {person.unread > 0 && (
                                        <span className="rounded-full bg-red-600 px-2 text-xs font-semibold text-white">
                                            {person.unread}
                                        </span>
                                    )}
                                </Link>
                            ))}
                        </CardContent>
                    </Card>

                    <Card className="rounded-2xl border-slate-200 shadow-sm">
                        <CardHeader>
                            <CardTitle className="text-base text-slate-900">
                                {selected?.name ?? 'Choose an employee'}
                            </CardTitle>
                        </CardHeader>
                        <CardContent>
                            {selected ? (
                                <Conversation
                                    key={selected.id}
                                    messages={messages}
                                    sendTo={`/department-admin/messages/${selected.id}`}
                                    empty="No messages yet."
                                />
                            ) : (
                                <p className="text-sm text-slate-500">
                                    Pick a name to read and reply.
                                </p>
                            )}
                        </CardContent>
                    </Card>
                </div>

                <Card className="rounded-2xl border-slate-200 shadow-sm">
                    <CardHeader>
                        <CardTitle className="text-base text-slate-900">
                            Send to everyone
                        </CardTitle>
                        <CardDescription>
                            Each employee gets it in their own conversation.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <form
                            className="flex flex-col gap-2 sm:flex-row sm:items-end"
                            onSubmit={(event) => {
                                event.preventDefault();
                                all.post(
                                    '/department-admin/messages/broadcast',
                                    {
                                        preserveScroll: true,
                                        onSuccess: () => all.reset(),
                                    },
                                );
                            }}
                        >
                            <textarea
                                aria-label="Message to everyone"
                                placeholder="Announcement for the whole team"
                                rows={2}
                                maxLength={2000}
                                value={all.data.body}
                                onChange={(e) =>
                                    all.setData('body', e.target.value)
                                }
                                className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-blue-500/30"
                            />
                            <Button
                                type="submit"
                                variant="outline"
                                disabled={
                                    all.processing ||
                                    people.length === 0 ||
                                    all.data.body.trim() === ''
                                }
                            >
                                Send to all
                            </Button>
                        </form>
                    </CardContent>
                </Card>
            </div>
        </>
    );
}
