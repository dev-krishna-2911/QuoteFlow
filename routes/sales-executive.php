<?php

use App\Http\Controllers\SalesExecutive\CustomerController;
use App\Http\Controllers\SalesExecutive\DashboardController;
use App\Http\Controllers\SalesExecutive\FollowUpController;
use App\Http\Controllers\SalesExecutive\IntegrationController;
use App\Http\Controllers\SalesExecutive\ProductController;
use App\Http\Controllers\SalesExecutive\ProfileController;
use App\Http\Controllers\SalesExecutive\PublicQuotationController;
use App\Http\Controllers\SalesExecutive\QuotationController;
use App\Http\Controllers\SalesExecutive\ReportController;
use Illuminate\Support\Facades\Route;

Route::get('q/{token}', [PublicQuotationController::class, 'show'])
    ->middleware('throttle:60,1')
    ->name('quotations.public');
Route::get('q/{token}/pdf', [PublicQuotationController::class, 'pdf'])
    ->middleware('throttle:30,1')
    ->name('quotations.public.pdf');
Route::get('q/{token}/pdf/download', [PublicQuotationController::class, 'pdfDownload'])
    ->middleware('throttle:30,1')
    ->name('quotations.public.pdf.download');

Route::middleware(['auth', 'verified', 'sales_executive', 'department_operational'])
    ->prefix('sales-executive')
    ->name('sales-executive.')
    ->group(function (): void {
        Route::get('/', DashboardController::class)->name('dashboard');
        Route::get('dashboard', DashboardController::class)->name('dashboard.alias');

        // Existing export route name kept; now exports department quotations.
        Route::get('export', [ReportController::class, 'export'])
            ->middleware('feature_enabled:CSV_EXPORT')
            ->name('export');

        // Quotations: static segments before the model binding.
        Route::get('quotations/create', [QuotationController::class, 'create'])->name('quotations.create');
        Route::post('quotations', [QuotationController::class, 'store'])->name('quotations.store');
        Route::get('quotations/{quotation}', [QuotationController::class, 'show'])->name('quotations.show');
        Route::get('quotations/{quotation}/edit', [QuotationController::class, 'edit'])->name('quotations.edit');
        Route::put('quotations/{quotation}', [QuotationController::class, 'update'])->name('quotations.update');
        Route::delete('quotations/{quotation}', [QuotationController::class, 'destroy'])->name('quotations.destroy');
        Route::post('quotations/{quotation}/submit', [QuotationController::class, 'submit'])->name('quotations.submit');
        Route::post('quotations/{quotation}/send', [QuotationController::class, 'send'])->name('quotations.send');
        Route::post('quotations/{quotation}/accept', [QuotationController::class, 'accept'])->name('quotations.accept');
        Route::post('quotations/{quotation}/reopen', [QuotationController::class, 'reopen'])->name('quotations.reopen');
        Route::post('quotations/{quotation}/duplicate', [QuotationController::class, 'duplicate'])->name('quotations.duplicate');
        Route::get('quotations/{quotation}/print', [QuotationController::class, 'print'])->name('quotations.print');
        Route::get('quotations/{quotation}/pdf', [QuotationController::class, 'pdf'])->name('quotations.pdf');
        Route::get('quotations/{quotation}/pdf/download', [QuotationController::class, 'pdfDownload'])->name('quotations.pdf.download');
        Route::post('quotations/{quotation}/links', [QuotationController::class, 'createLink'])
            ->middleware('feature_enabled:SECURE_QUOTATION_LINKS')
            ->name('quotations.links.store');
        Route::delete('quotations/{quotation}/links/{link}', [QuotationController::class, 'revokeLink'])
            ->middleware('feature_enabled:SECURE_QUOTATION_LINKS')
            ->name('quotations.links.destroy');

        // Customers.
        Route::get('customers', [CustomerController::class, 'index'])->name('customers.index');
        Route::get('customers/search', [CustomerController::class, 'searchJson'])->name('customers.search');
        Route::post('customers', [CustomerController::class, 'store'])->name('customers.store');
        Route::post('customers/json', [CustomerController::class, 'storeJson'])->name('customers.store.json');
        Route::get('customers/{customer}/json', [CustomerController::class, 'showJson'])->name('customers.show.json');
        Route::put('customers/{customer}', [CustomerController::class, 'update'])->name('customers.update');
        Route::post('customers/import', [CustomerController::class, 'import'])
            ->middleware(['feature_enabled:CSV_IMPORT'])
            ->name('customers.import');
        Route::get('customers/export', [CustomerController::class, 'export'])
            ->middleware(['feature_enabled:CSV_EXPORT'])
            ->name('customers.export');

        // Products & services (read-only for this role).
        Route::get('products', [ProductController::class, 'index'])->name('products.index');
        Route::get('products/search', [ProductController::class, 'searchJson'])->name('products.search');
        Route::get('products/{product}/json', [ProductController::class, 'showJson'])->name('products.show.json');

        // Follow-ups.
        Route::get('follow-ups', [FollowUpController::class, 'index'])->name('follow-ups.index');
        Route::post('follow-ups', [FollowUpController::class, 'store'])->name('follow-ups.store');
        Route::post('follow-ups/{followUp}/complete', [FollowUpController::class, 'complete'])->name('follow-ups.complete');

        // Reports.
        Route::get('reports', [ReportController::class, 'index'])->name('reports.index');
        Route::get('reports/export', [ReportController::class, 'export'])
            ->middleware('feature_enabled:CSV_EXPORT')
            ->name('reports.export');

        // Profile.
        Route::get('profile', [ProfileController::class, 'index'])->name('profile');
        Route::put('profile', [ProfileController::class, 'update'])->name('profile.update');

        // ERP/API status (honest placeholder; feature-gated server-side).
        Route::get('integrations/erp', [IntegrationController::class, 'status'])
            ->middleware('feature_enabled:ERP_API_INTEGRATION')
            ->name('integrations.erp');
        Route::post('integrations/erp/sync', [IntegrationController::class, 'sync'])
            ->middleware('feature_enabled:ERP_API_INTEGRATION')
            ->name('integrations.erp.sync');
    });

// Approval actions are intentionally outside the `sales_executive` role gate:
// an active Department Admin (or authorized approver) with the approval
// permission may approve/reject their own department's quotations.
Route::middleware(['auth', 'verified', 'department_operational'])
    ->prefix('sales-executive/quotations')
    ->name('sales-executive.quotations.')
    ->group(function (): void {
        Route::post('{quotation}/approve', [QuotationController::class, 'approve'])->name('approve');
        Route::post('{quotation}/reject', [QuotationController::class, 'reject'])->name('reject');
    });
