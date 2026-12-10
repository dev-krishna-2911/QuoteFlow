<?php

use App\Http\Controllers\DepartmentAdmin\DepartmentAdminController;
use App\Http\Controllers\DepartmentAdmin\DepartmentAdminEmployeeController;
use App\Http\Controllers\SalesExecutive\QuotationController;
use Illuminate\Support\Facades\Route;
use Inertia\Inertia;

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

        Route::get('activity', [DepartmentAdminController::class, 'activity'])->name('activity');
        Route::get('reports', [DepartmentAdminController::class, 'reports'])->name('reports');
        Route::get('settings', [DepartmentAdminController::class, 'settings'])->name('settings');

        Route::get('integrations', fn () => Inertia::render('department-admin/unavailable', ['title' => 'Integrations']))->middleware('feature_enabled:ERP_API_INTEGRATION')->name('integrations');

        // Quotations waiting for approval and the read-only review page (D-F).
        // Approve and Return post to the shared approval routes.
        Route::get('quotations', [QuotationController::class, 'approvals'])->name('quotations');
        Route::get('quotations/{quotation}', [QuotationController::class, 'review'])->name('quotations.show');
        Route::get('quotations/{quotation}/pdf', [QuotationController::class, 'reviewPdf'])->name('quotations.pdf');
        Route::get('quotations/{quotation}/pdf/download', [QuotationController::class, 'reviewPdf'])->name('quotations.pdf.download');
        Route::get('quotations/{quotation}/images/{image}', [QuotationController::class, 'reviewImage'])
            ->middleware('throttle:240,1')
            ->name('quotations.image');

        // Nav targets with no backing table/module in this app → honest unavailable.
        foreach (['products-services', 'customers', 'pricing', 'quotation-templates'] as $module) {
            Route::get($module, fn () => Inertia::render('department-admin/unavailable', ['title' => ucwords(str_replace('-', ' ', $module))]))->name($module);
        }
    });
