export type DepartmentStatus = 'active' | 'inactive';

export type MembershipStatus = 'active' | 'inactive';

export type Paginated<T> = {
    data: T[];
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
    from: number | null;
    to: number | null;
    links: { url: string | null; label: string; active: boolean }[];
};

export type DepartmentSummary = {
    id: number;
    name: string;
    code: string | null;
    status: DepartmentStatus;
    memberCount?: number;
    admins?: { id: number; name: string | null; email: string | null }[];
};

export type Department = {
    id: number;
    name: string;
    code: string | null;
    description: string | null;
    status: DepartmentStatus;
    createdAt: string | null;
    memberCount: number;
    membershipCount: number;
    admins: { id: number; name: string | null; email: string | null }[];
    enabledFeatureCount: number | null;
    members?: DepartmentMember[];
    featureEntitlements?: FeatureEntitlement[];
};

export type DepartmentMember = {
    id: number;
    userId: number;
    name: string | null;
    email: string | null;
    role: string | null;
    roleSlug: string | null;
    status: MembershipStatus;
};

export type AdminSummary = {
    id: number;
    userId: number;
    name: string | null;
    email: string | null;
    userStatus: string | null;
    department: string | null;
    departmentId: number;
    departmentCode: string | null;
    membershipStatus: MembershipStatus;
    assignedAt: string | null;
};

export type DepartmentOption = {
    id: number;
    name: string;
    code: string | null;
    status?: string;
};
export type UserOption = {
    id: number;
    name: string;
    email: string;
    status?: string;
};

export type FeatureEntitlement = {
    id: number;
    department_id: number;
    feature: string;
    enabled: boolean;
    changed_at: string | null;
    changed_by: number | null;
    department?: DepartmentOption | null;
    changedBy?: { id: number; name: string; email: string } | null;
};

export type AuditLog = {
    id: number;
    actor: string | null;
    actorId: number | null;
    action: string;
    targetType: string | null;
    targetId: number | null;
    department: string | null;
    departmentId: number | null;
    result: string;
    metadata: Record<string, unknown> | null;
    ipAddress: string | null;
    createdAt: string | null;
};

export type DashboardStats = {
    totalDepartments: number;
    activeDepartments: number;
    inactiveDepartments: number;
    totalUsers: number;
    departmentAdmins: number;
    superAdmins: number;
    totalMemberships: number;
    enabledFeatures: number;
    disabledFeatures: number;
    totalEmployees: number;
    platformActivity24h: number;
    quotations: number | null;
    customers: number | null;
    totalQuotations: number | null;
    totalCustomers: number | null;
    hasQuotationData: boolean;
};

export type TrendPoint = {
    month: string;
    label: string;
    created: number;
    approved: number;
};

export type TopDepartment = {
    id: number;
    name: string;
    code: string | null;
    status: string;
    members: number;
    quotationCount: number | null;
    quotationValue: number | null;
    value: number;
    progress: number;
};

export type AuditActivity = AuditLog & { status: string };

export type ActivityFeed = Paginated<AuditActivity> & {
    actions: string[];
    filters: {
        search: string;
        action: string;
        department_id: number;
        actor_id: number;
        from: string;
        to: string;
        status: string;
    };
};
