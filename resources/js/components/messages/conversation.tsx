import { useForm } from '@inertiajs/react';
import { Send } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';

export type Message = {
    id: number;
    body: string;
    mine: boolean;
    sender: string | null;
    at: string | null;
};

export function Conversation({
    messages,
    sendTo,
    empty,
}: {
    messages: Message[];
    sendTo: string;
    empty: string;
}) {
    const form = useForm({ body: '' });
    const list = useRef<HTMLDivElement>(null);
    const lastId = messages.at(-1)?.id;

    useEffect(() => {
        list.current?.scrollTo({ top: list.current.scrollHeight });
    }, [lastId]);

    return (
        <div className="flex min-h-0 flex-col gap-3">
            <div
                ref={list}
                className="flex h-[26rem] flex-col gap-3 overflow-y-auto rounded-xl bg-slate-50 p-3"
            >
                {messages.length === 0 && (
                    <p className="m-auto text-sm text-slate-500">{empty}</p>
                )}
                {messages.map((message) => (
                    <div
                        key={message.id}
                        className={cn(
                            'max-w-[80%] rounded-2xl px-3 py-2 text-sm',
                            message.mine
                                ? 'self-end bg-blue-600 text-white'
                                : 'self-start border border-slate-200 bg-white text-slate-800',
                        )}
                    >
                        <p className="break-words whitespace-pre-wrap">
                            {message.body}
                        </p>
                        <p
                            className={cn(
                                'mt-1 text-[11px]',
                                message.mine
                                    ? 'text-blue-100'
                                    : 'text-slate-400',
                            )}
                        >
                            {message.mine ? 'You' : message.sender}
                            {message.at && ` · ${formatDateTime(message.at)}`}
                        </p>
                    </div>
                ))}
            </div>
            <form
                className="flex items-end gap-2"
                onSubmit={(event) => {
                    event.preventDefault();
                    form.post(sendTo, {
                        preserveScroll: true,
                        onSuccess: () => form.reset(),
                    });
                }}
            >
                <textarea
                    aria-label="Message"
                    placeholder="Write a message"
                    rows={2}
                    maxLength={2000}
                    value={form.data.body}
                    onChange={(e) => form.setData('body', e.target.value)}
                    className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-blue-500/30"
                />
                <Button
                    type="submit"
                    disabled={form.processing || form.data.body.trim() === ''}
                    className="bg-blue-600 hover:bg-blue-700"
                >
                    <Send className="size-4" aria-hidden />
                    Send
                </Button>
            </form>
            {form.errors.body && (
                <p className="text-sm text-red-600">{form.errors.body}</p>
            )}
        </div>
    );
}
