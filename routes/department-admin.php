<?php

use App\Http\Controllers\DepartmentAdmin\DepartmentAdminController;
use App\Http\Controllers\DepartmentAdmin\DepartmentAdminEmployeeController;
use App\Http\Controllers\DepartmentAdmin\DepartmentInsightsController;
use App\Http\Controllers\DepartmentAdmin\DepartmentMessageController;
use App\Http\Controllers\SalesExecutive\QuotationController;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth', 'verified', 'department_admin'])
    ->prefix('department-admin')
    ->name('department-admin.')
    ->group(function (): void {
        Route::get('/', [DepartmentAdminController::class, 'dashboard'])->name('dashboard');
        Route::get('dashboard', [DepartmentAdminController::class, 'dashboard'])->name('dashboard.alias');
        Route::get('department', [DepartmentAdminController::class, 'department'])->name('department');

        // Employees (list) — department-scoped
        Route::get('employees', [DepartmentAdminController::class, 'employees'])->name('employees');

        // Employee Management actions (department-isolated server-side)
        // static `import` segments before `employees/{employee}`
        Route::get('employees/export', [DepartmentAdminEmployeeController::class, 'exportCsv'])->middleware('feature_enabled:CSV_EXPORT')->name('employees.export');
        Route::post('employees/import', [DepartmentAdminEmployeeController::class, 'import'])->middleware(['feature_enabled:CSV_IMPORT', 'feature_enabled:EMPLOYEE_MANAGEMENT'])->name('employees.import');
        Route::post('employees/import/preview', [DepartmentAdminEmployeeController::class, 'importPreview'])->middleware('feature_enabled:CSV_IMPORT')->name('employees.import-preview');
        Route::post('employees', [DepartmentAdminEmployeeController::class, 'store'])->middleware('feature_enabled:EMPLOYEE_MANAGEMENT')->name('employees.store');
        Route::put('employees/{employee}', [DepartmentAdminEmployeeController::class, 'update'])->name('employees.update');
        Route::post('employees/{employee}/activate', [DepartmentAdminEmployeeController::class, 'activate'])->name('employees.activate');
        Route::post('employees/{employee}/deactivate', [DepartmentAdminEmployeeController::class, 'deactivate'])->name('employees.deactivate');
        Route::post('employees/{employee}/remove', [DepartmentAdminEmployeeController::class, 'remove'])->name('employees.remove');

        Route::get('employees/{employee}/permissions', [DepartmentAdminEmployeeController::class, 'permissions'])->name('employees.permissions');
        Route::put('employees/{employee}/permissions', [DepartmentAdminEmployeeController::class, 'updatePermission'])->middleware('throttle:60,1')->name('employees.permissions.update');

        Route::get('messages', [DepartmentMessageController::class, 'index'])->name('messages');
        Route::middleware('throttle:30,1')->group(function (): void {
            Route::post('messages/broadcast', [DepartmentMessageController::class, 'broadcast'])->name('messages.broadcast');
            Route::post('messages/{employee}', [DepartmentMessageController::class, 'store'])->name('messages.store');
        });

        Route::get('activity', [DepartmentAdminController::class, 'activity'])->name('activity');
        Route::get('reports', [DepartmentInsightsController::class, 'reports'])->name('reports');
        Route::get('reports/export', [DepartmentInsightsController::class, 'exportReport'])->middleware('feature_enabled:CSV_EXPORT')->name('reports.export');
        Route::get('leads', [DepartmentInsightsController::class, 'leads'])->name('leads');
        Route::get('pricing', [DepartmentInsightsController::class, 'pricing'])->name('pricing');
        Route::get('company', [DepartmentAdminController::class, 'company'])->name('company');
        Route::put('company', [DepartmentAdminController::class, 'updateCompany'])->middleware('throttle:30,1')->name('company.update');
        Route::get('settings', [DepartmentAdminController::class, 'settings'])->name('settings');
        Route::post('settings/logo', [DepartmentAdminController::class, 'updateLogo'])->middleware('throttle:20,1')->name('settings.logo.update');
        Route::delete('settings/logo', [DepartmentAdminController::class, 'removeLogo'])->name('settings.logo.destroy');

        Route::get('integrations', [DepartmentInsightsController::class, 'integrations'])->middleware('feature_enabled:ERP_API_INTEGRATION')->name('integrations');

        // Quotations waiting for approval and the read-only review page (D-F).
        // Approve and Return post to the shared approval routes.
        Route::get('quotations', [QuotationController::class, 'approvals'])->name('quotations');
        Route::get('quotations/{quotation}', [QuotationController::class, 'review'])->name('quotations.show');
        Route::get('quotations/{quotation}/pdf', [QuotationController::class, 'reviewPdf'])->name('quotations.pdf');
        Route::get('quotations/{quotation}/pdf/download', [QuotationController::class, 'reviewPdf'])->name('quotations.pdf.download');
        Route::get('quotations/{quotation}/images/{image}', [QuotationController::class, 'reviewImage'])
            ->middleware('throttle:240,1')
            ->name('quotations.image');

        // These modules live under Manage Quotations; old links keep working.
        Route::redirect('customers', '/sales-executive/customers')->name('customers');
        Route::redirect('products-services', '/sales-executive/items')->name('products-services');
        Route::redirect('quotation-templates', '/sales-executive/layouts')->name('quotation-templates');
    });
