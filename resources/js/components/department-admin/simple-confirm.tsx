import { ConfirmationModal } from '@/components/super-admin/confirmation-modal';

/** Thin wrapper matching `body`/`confirm` naming used on this page. */
export function SimpleConfirm({
    open,
    onOpenChange,
    title,
    body,
    confirm,
    onConfirm,
    children,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: string;
    body: React.ReactNode;
    confirm: string;
    onConfirm: () => void;
    children?: React.ReactNode;
}) {
    return (
        <ConfirmationModal
            open={open}
            onOpenChange={onOpenChange}
            title={title}
            description={body}
            confirmLabel={confirm}
            onConfirm={onConfirm}
        >
            {children}
        </ConfirmationModal>
    );
}
