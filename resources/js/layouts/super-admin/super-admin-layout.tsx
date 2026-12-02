import { useState } from 'react';
import { SuperAdminSidebar } from '@/components/super-admin/super-admin-sidebar';
import { SuperAdminTopbar } from '@/components/super-admin/super-admin-topbar';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';

/**
 * Single shared layout for every Super Admin page.
 * - Desktop: fixed ~256px navy sidebar + light content.
 * - Tablet/mobile: working drawer; closes after navigation.
 */
export default function SuperAdminLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    const [mobileOpen, setMobileOpen] = useState(false);

    return (
        <div className="flex min-h-svh w-full bg-slate-100">
            {/* Desktop sidebar */}
            <div className="hidden lg:sticky lg:top-0 lg:flex lg:h-svh">
                <SuperAdminSidebar />
            </div>

            {/* Mobile drawer */}
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
                <SheetContent
                    side="left"
                    className="w-64 gap-0 border-white/10 bg-[#0d1829] p-0 text-white [&>button]:text-white"
                >
                    <SheetTitle className="sr-only">
                        Super Admin navigation
                    </SheetTitle>
                    <SuperAdminSidebar
                        className="w-full"
                        onNavigate={() => setMobileOpen(false)}
                    />
                </SheetContent>
            </Sheet>

            <div className="flex min-w-0 flex-1 flex-col">
                <SuperAdminTopbar onOpenMobileNav={() => setMobileOpen(true)} />
                <main className="min-w-0 flex-1 p-4 sm:p-6">{children}</main>
            </div>
        </div>
    );
}
