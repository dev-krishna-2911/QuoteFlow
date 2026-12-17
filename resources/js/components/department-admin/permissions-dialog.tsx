import { PermissionToggles } from '@/components/department-admin/permission-toggles';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';

export function PermissionsDialog({
    employee,
    onClose,
}: {
    employee: { id: number; name: string | null } | null;
    onClose: () => void;
}) {
    return (
        <Dialog
            open={employee !== null}
            onOpenChange={(open) => !open && onClose()}
        >
            <DialogContent className="max-h-[85vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Permissions · {employee?.name}</DialogTitle>
                    <DialogDescription>
                        Revoke or give back a feature for this employee only.
                    </DialogDescription>
                </DialogHeader>
                {employee && (
                    <PermissionToggles
                        key={employee.id}
                        employeeId={employee.id}
                    />
                )}
            </DialogContent>
        </Dialog>
    );
}
