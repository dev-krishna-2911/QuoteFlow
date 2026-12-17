# Department Admin Module

**What this file is:** the reference for the Department Admin module as built.
**Verified against code:** 2026-12-15, branch `sale-executive_Item_feature_upadte` (includes changes not yet committed).

## Access

- Prefix `/department-admin`, route file `routes/department-admin.php`, middleware `auth`, `verified`, `department_admin`.
- The department always comes from the admin's active membership, never from the browser. Records of another department return 403 or 404.
- Layout `layouts/department-admin/department-admin-layout.tsx`, sidebar `components/department-admin/department-admin-navigation.ts`.

## Pages

| Sidebar entry | Address | What it does |
| --- | --- | --- |
| Dashboard | `/department-admin` | Counts that link to their page, quotation value per currency, quotations waiting for approval, recent activity, add employee and CSV import |
| Manage Quotations | `/sales-executive/quotations` | Everything about quotations, as the tabs below |
| Employees | `/department-admin/employees` | Add, edit, activate, deactivate, remove, CSV import and export, **Permissions** |
| Messages | `/department-admin/messages` | **Approval requests** with the employee's note (View, Approve, Reject; Reject returns the quotation to draft with a reason), one conversation per sales employee, **Send to everyone** |
| Leads & Follow-ups | `/department-admin/leads` | All team leads and pending follow-ups, view only |
| Reports | `/department-admin/reports` | Per salesperson, monthly, by status, top customers, date filter, CSV (`CSV_EXPORT`) |
| Activity | `/department-admin/activity` | Audit log of the department |
| Integrations | `/department-admin/integrations` | ERP status; no connection exists. Needs `ERP_API_INTEGRATION` |
| Settings | `/department-admin/settings` | Quotation logo (PNG/JPG, replaces the platform logo on this department's quotations and PDFs, old ones included, except where a salesman chose an own logo on the live preview), employee permission switches, change your own password (current password required), department details and which features are on |

Tabs inside Manage Quotations (`components/sales-executive/manage-tabs.tsx`). Approvals and Pricing are shown to the admin only:

| Tab | Address | What it does |
| --- | --- | --- |
| Quotations | `/sales-executive/quotations` | The department's quotations |
| Approvals | `/department-admin/quotations` | Approval queue and review: key figures, the employee's note, missing terms and the PDF on the page |
| Customers | `/sales-executive/customers` | Department customers |
| Items | `/sales-executive/items` | The department's Items library (add and edit) |
| Products & Services | `/sales-executive/products` | Read-only product catalog |
| Pricing | `/department-admin/pricing` | Price, allowed range and brand prices per item; editing is in the item editor |
| Layouts | `/sales-executive/layouts` | Quotation layouts |
| Annexures | `/sales-executive/annexures` | Named PDFs or pictures to attach behind quotations |
| Quotation profile | `/sales-executive/quotation-profile` | Details printed on quotations |

The old addresses `customers`, `products-services` and `quotation-templates` under `/department-admin` redirect to the pages above. The `/sales-executive` pages an admin may open are listed in `EnsureSalesExecutive::ADMIN_ROUTES`.

Money from different currencies is never added together. Reports count a quotation and its revisions once.

## Employee permissions

The admin can revoke or give back, per employee: manual quotation creation, quotation email, secure links, CSV import, CSV export, ERP.

- Stored in `employee_feature_permissions` and enforced by `FeatureEntitlementService::can()`. It only narrows: a feature off for the department stays off.
- A block set by Super Admin cannot be changed by a department admin.
- Admins cannot change their own or another admin's permissions.
- Individual areas such as Customers or Leads cannot be revoked per employee.

## Messages

- Table `department_messages`: department, employee, sender, body (max 2000 characters), `read_at`. All admins of a department share the inbox.
- Employees use `/sales-executive/messages`.
- The header bell shows the unread count (shared prop `unreadMessages`). Message pages refresh every 15 seconds.

## Account protection

An admin cannot edit, activate or deactivate a login that also belongs to another department; Super Admin must do it. The employee export writes formula-like text as plain text.

## Files and tests

| File | Job |
| --- | --- |
| `DepartmentAdmin/DepartmentAdminController.php` | Dashboard, employee list, activity, settings |
| `DepartmentAdmin/DepartmentAdminEmployeeController.php` | Employee actions, permissions, CSV |
| `DepartmentAdmin/DepartmentInsightsController.php` | Reports, leads, pricing, integrations |
| `DepartmentAdmin/DepartmentMessageController.php` | Admin inbox |
| `SalesExecutive/MessageController.php` | Employee inbox |

Tests: `DepartmentAdmin*Test.php` and `SecurityIsolationTest.php` in `tests/Feature/`.

## Not built

- ERP synchronisation.
- Moving a lead from one employee to another.
- Per-area permissions (Customers, Leads and so on).
