<?php

use App\Http\Controllers\SuperAdmin\ActivityController;
use App\Http\Controllers\SuperAdmin\AuditLogController;
use App\Http\Controllers\SuperAdmin\DepartmentAdminController;
use App\Http\Controllers\SuperAdmin\DepartmentController;
use App\Http\Controllers\SuperAdmin\EmployeeController;
use App\Http\Controllers\SuperAdmin\FeatureEntitlementController;
use App\Http\Controllers\SuperAdmin\ReportController;
use App\Http\Controllers\SuperAdmin\SettingController;
use App\Http\Controllers\SuperAdmin\SuperAdminController;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth', 'verified', 'super_admin'])
    ->prefix('super-admin')
    ->name('super-admin.')
    ->group(function (): void {
        Route::get('/', [SuperAdminController::class, 'dashboard'])->name('dashboard');

        // Departments
        Route::get('departments', [DepartmentController::class, 'index'])->name('departments.index');
        Route::get('departments/create', [DepartmentController::class, 'create'])->name('departments.create');
        Route::post('departments', [DepartmentController::class, 'store'])->name('departments.store');
        Route::get('departments/{department}', [DepartmentController::class, 'show'])->name('departments.show');
        Route::get('departments/{department}/edit', [DepartmentController::class, 'edit'])->name('departments.edit');
        Route::put('departments/{department}', [DepartmentController::class, 'update'])->name('departments.update');
        Route::patch('departments/{department}', [DepartmentController::class, 'update'])->name('departments.update');
        Route::post('departments/{department}/activate', [DepartmentController::class, 'activate'])->name('departments.activate');
        Route::post('departments/{department}/deactivate', [DepartmentController::class, 'deactivate'])->name('departments.deactivate');

        // Department Admins
        Route::get('admins', [DepartmentAdminController::class, 'index'])->name('admins.index');
        Route::post('admins', [DepartmentAdminController::class, 'store'])->name('admins.store');
        Route::get('admins/{membership}', [DepartmentAdminController::class, 'show'])->name('admins.show');
        Route::put('admins/{membership}', [DepartmentAdminController::class, 'update'])->name('admins.update');
        Route::patch('admins/{membership}', [DepartmentAdminController::class, 'update'])->name('admins.update');
        Route::put('admins/{membership}/user', [DepartmentAdminController::class, 'updateUser'])->name('admins.user.update');
        Route::post('admins/{membership}/reset-password', [DepartmentAdminController::class, 'resetPassword'])->name('admins.reset-password');
        Route::post('admins/{membership}/set-active', [DepartmentAdminController::class, 'setUserActive'])->name('admins.set-active');
        Route::post('admins/{membership}/activate', [DepartmentAdminController::class, 'activate'])->name('admins.activate');
        Route::post('admins/{membership}/deactivate', [DepartmentAdminController::class, 'deactivate'])->name('admins.deactivate');
        // Permanently delete a Department Admin (password-verified, audited, rate-limited).
        Route::post('admins/{membership}/delete', [DepartmentAdminController::class, 'destroy'])
            ->middleware('throttle:6,1')
            ->name('admins.destroy');

        // Employee Management (existing users + memberships; no separate table).
        // Static segments before {user}.
        Route::get('employees/list', [EmployeeController::class, 'list'])->name('employees.list');
        Route::get('employees/departments', [EmployeeController::class, 'departments'])->name('employees.departments');
        Route::get('employees/suggestions', [EmployeeController::class, 'suggestions'])->name('employees.suggestions');
        Route::get('employees/lookup', [EmployeeController::class, 'lookup'])->name('employees.lookup');
        Route::get('employees/{user}', [EmployeeController::class, 'show'])->name('employees.show');
        Route::put('employees/{user}', [EmployeeController::class, 'update'])->name('employees.update');
        Route::post('employees/{user}/activate', [EmployeeController::class, 'activate'])->name('employees.activate');
        Route::post('employees/{user}/deactivate', [EmployeeController::class, 'deactivate'])->name('employees.deactivate');
        Route::delete('employees/{user}', [EmployeeController::class, 'destroy'])->name('employees.destroy');

        // Feature entitlements
        Route::get('features', [FeatureEntitlementController::class, 'index'])->name('features.index');
        Route::put('features', [FeatureEntitlementController::class, 'update'])->name('features.update');
        Route::patch('features', [FeatureEntitlementController::class, 'update'])->name('features.update');

        // Granular feature management (additive; auth + verified + super_admin).
        Route::get('features/departments/{department}', [FeatureEntitlementController::class, 'showDepartment'])->name('features.department');
        Route::get('features/employees', [FeatureEntitlementController::class, 'employees'])->name('features.employees');
        Route::get('features/history', [FeatureEntitlementController::class, 'history'])->name('features.history');
        Route::put('features/employees/{user}', [FeatureEntitlementController::class, 'updateEmployee'])->name('features.employee.update');
        Route::patch('features/employees/{user}', [FeatureEntitlementController::class, 'updateEmployee'])->name('features.employee.update');

        // Audit logs (immutable via update; explicit password-verified deletion)
        Route::get('audit-logs', [AuditLogController::class, 'index'])->name('audit.index');
        Route::delete('audit-logs', [AuditLogController::class, 'destroyAll'])
            ->middleware('throttle:6,1')
            ->name('audit.destroy-all');
        Route::get('audit-logs/{auditLog}', [AuditLogController::class, 'show'])->name('audit.show');
        Route::delete('audit-logs/{auditLog}', [AuditLogController::class, 'destroy'])
            ->middleware('throttle:6,1')
            ->name('audit.destroy');

        // Activity monitoring
        Route::get('activity', [ActivityController::class, 'index'])->name('activity.index');

        // Reports & analytics
        Route::get('reports', [ReportController::class, 'index'])->name('reports.index');

        // Platform settings (Super Admin only; non-secret; audited)
        Route::get('settings', [SettingController::class, 'edit'])->name('settings.edit');
        Route::post('settings', [SettingController::class, 'update'])->name('settings.update');
        // Platform identity (name + optional logo) with current-password verification
        Route::post('settings/platform-identity', [SettingController::class, 'updatePlatformIdentity'])->name('settings.platform-identity.update');
        // Company logo upload (backend-validated, safe storage)
        Route::post('settings/logo', [SettingController::class, 'uploadLogo'])->name('settings.logo');
        // Security settings + supported policy
        Route::get('settings/security', [SettingController::class, 'security'])->name('settings.security.edit');
        Route::post('settings/security', [SettingController::class, 'updateSecurity'])->name('settings.security.update');
        // Change authenticated Super Admin password (rate-limited)
        Route::post('settings/password', [SettingController::class, 'changePassword'])
            ->middleware('throttle:6,1')
            ->name('settings.password.update');
        // Session security
        Route::post('settings/session/force-logout', [SettingController::class, 'forceLogoutOtherSessions'])->name('settings.session.force-logout');
        // Notification preferences
        Route::post('settings/notifications', [SettingController::class, 'updateNotifications'])->name('settings.notifications.update');
    });
