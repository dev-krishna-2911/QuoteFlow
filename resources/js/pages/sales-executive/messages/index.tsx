import { Head, usePoll } from '@inertiajs/react';
import { Conversation, type Message } from '@/components/messages/conversation';
import { SalesPageHeading } from '@/components/sales-executive/page-heading';
import { Card, CardContent } from '@/components/ui/card';

export default function SalesMessages({
    department,
    messages,
}: {
    department: { id: number; name: string };
    messages: Message[];
}) {
    usePoll(15000, { only: ['messages', 'unreadMessages'] });

    return (
        <>
            <Head title="Messages" />
            <div className="flex flex-col gap-6">
                <SalesPageHeading
                    title="Messages"
                    description={`Your conversation with the ${department.name} admin.`}
                />
                <Card className="max-w-3xl rounded-2xl border-slate-200 shadow-sm">
                    <CardContent className="pt-6">
                        <Conversation
                            messages={messages}
                            sendTo="/sales-executive/messages"
                            empty="No messages yet. Write to your department admin."
                        />
                    </CardContent>
                </Card>
            </div>
        </>
    );
}
