import type { ReactNode } from 'react';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

/**
 * Reusable small modal for settings-related actions.
 * Centered, responsive, scrollable, viewport-safe. Cancel never saves.
 */
export function SettingsModal({
    open,
    onOpenChange,
    title,
    description,
    children,
    footer,
    processing = false,
    onSave,
    saveLabel = 'Save Changes',
    cancelLabel = 'Cancel',
    onCancel,
    hideFooter = false,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: string;
    description?: string;
    children: ReactNode;
    footer?: ReactNode;
    processing?: boolean;
    onSave?: () => void;
    saveLabel?: string;
    cancelLabel?: string;
    onCancel?: () => void;
    hideFooter?: boolean;
}) {
    const cancel = () => {
        onCancel?.();
        onOpenChange(false);
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90vh] w-[calc(100vw-2rem)] max-w-lg overflow-y-auto rounded-2xl border-slate-200 bg-white p-6 sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle className="text-lg font-semibold text-slate-900">
                        {title}
                    </DialogTitle>
                    {description ? (
                        <DialogDescription className="text-sm text-slate-500">
                            {description}
                        </DialogDescription>
                    ) : null}
                </DialogHeader>

                <div className="py-2">{children}</div>

                {hideFooter ? null : (
                    <DialogFooter className="gap-2 sm:gap-2">
                        {footer ?? (
                            <>
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={cancel}
                                    disabled={processing}
                                    className="h-10"
                                >
                                    {cancelLabel}
                                </Button>
                                <Button
                                    type="button"
                                    onClick={onSave}
                                    disabled={processing}
                                    className="h-10 bg-blue-600 text-white hover:bg-blue-700"
                                >
                                    {processing ? 'Saving…' : saveLabel}
                                </Button>
                            </>
                        )}
                    </DialogFooter>
                )}
            </DialogContent>
        </Dialog>
    );
}
