<?php

use App\Http\Controllers\SalesExecutive\SalesExecutiveController;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth', 'verified', 'sales_executive', 'department_operational'])
    ->prefix('sales-executive')
    ->name('sales-executive.')
    ->group(function (): void {
        Route::get('/', [SalesExecutiveController::class, 'dashboard'])->name('dashboard');
        Route::get('dashboard', [SalesExecutiveController::class, 'dashboard'])->name('dashboard.alias');
        Route::get('export', [SalesExecutiveController::class, 'exportCsv'])->middleware('feature_enabled:CSV_EXPORT')->name('export');
    });
