<?php

use App\Http\Controllers\SalesExecutive\AnnexureController;
use App\Http\Controllers\SalesExecutive\CustomerController;
use App\Http\Controllers\SalesExecutive\DashboardController;
use App\Http\Controllers\SalesExecutive\FollowUpController;
use App\Http\Controllers\SalesExecutive\IntegrationController;
use App\Http\Controllers\SalesExecutive\ItemController;
use App\Http\Controllers\SalesExecutive\ItemImportController;
use App\Http\Controllers\SalesExecutive\ItemSettingsController;
use App\Http\Controllers\SalesExecutive\LeadController;
use App\Http\Controllers\SalesExecutive\ManageQuotationsController;
use App\Http\Controllers\SalesExecutive\MessageController;
use App\Http\Controllers\SalesExecutive\ProductController;
use App\Http\Controllers\SalesExecutive\ProfileController;
use App\Http\Controllers\SalesExecutive\PublicQuotationController;
use App\Http\Controllers\SalesExecutive\QuotationController;
use App\Http\Controllers\SalesExecutive\QuotationImageController;
use App\Http\Controllers\SalesExecutive\QuotationLayoutController;
use App\Http\Controllers\SalesExecutive\QuotationLineImportController;
use App\Http\Controllers\SalesExecutive\ReportController;
use App\Http\Controllers\SalesExecutive\SalesProfileController;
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
Route::get('q/{token}/images/{image}', [PublicQuotationController::class, 'image'])
    ->middleware('throttle:120,1')
    ->name('quotations.public.image');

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
        Route::get('quotations', ManageQuotationsController::class)->name('quotations.index');
        Route::post('quotations/delete-drafts', [ManageQuotationsController::class, 'destroyDrafts'])
            ->middleware('throttle:10,1')
            ->name('quotations.drafts.destroy');
        Route::get('quotations/create', [QuotationController::class, 'create'])->name('quotations.create');
        Route::post('quotations', [QuotationController::class, 'store'])->name('quotations.store');
        // Auto-save (JSON): first save creates the draft, later saves update it. Drafts only.
        Route::post('quotations/autosave', [QuotationController::class, 'autosaveStore'])
            ->middleware(['feature_enabled:MANUAL_QUOTATION_CREATION', 'throttle:60,1'])
            ->name('quotations.autosave.store');
        Route::put('quotations/{quotation}/autosave', [QuotationController::class, 'autosaveUpdate'])
            ->middleware(['feature_enabled:MANUAL_QUOTATION_CREATION', 'throttle:60,1'])
            ->name('quotations.autosave.update');
        // Pictures for lines and groups (private disk; department only).
        Route::post('quotation-images', [QuotationImageController::class, 'store'])
            ->middleware(['feature_enabled:MANUAL_QUOTATION_CREATION', 'throttle:30,1'])
            ->name('quotation-images.store');
        Route::get('quotation-images/{image}', [QuotationImageController::class, 'show'])
            ->name('quotation-images.show');

        // Import lines from a CSV/TSV file or pasted rows (JSON preview; saves nothing).
        // Create-page time-savers (P3.6, P3.7): read-only JSON, department only.
        Route::middleware(['feature_enabled:MANUAL_QUOTATION_CREATION', 'throttle:120,1'])->group(function (): void {
            Route::get('quotations/price-memory', [QuotationController::class, 'priceMemory'])->name('quotations.price-memory');
            Route::get('quotations/repeat-sources', [QuotationController::class, 'repeatSources'])->name('quotations.repeat-sources');
            Route::get('quotations/{quotation}/repeat-lines', [QuotationController::class, 'repeatLines'])->name('quotations.repeat-lines');
        });
        // Paste customer message (P3.16): reads the message; saves nothing.
        Route::post('quotations/read-message', [QuotationController::class, 'readMessage'])
            ->middleware(['feature_enabled:MANUAL_QUOTATION_CREATION', 'throttle:30,1'])
            ->name('quotations.read-message');

        Route::post('quotations/import-lines', QuotationLineImportController::class)
            ->middleware(['feature_enabled:CSV_IMPORT', 'feature_enabled:MANUAL_QUOTATION_CREATION', 'throttle:30,1'])
            ->name('quotations.import-lines');
        Route::get('quotations/import-lines/sample', [ItemImportController::class, 'lineSample'])
            ->middleware(['feature_enabled:CSV_IMPORT', 'feature_enabled:MANUAL_QUOTATION_CREATION', 'throttle:30,1'])
            ->name('quotations.import-lines.sample');
        Route::get('quotations/{quotation}', [QuotationController::class, 'show'])->name('quotations.show');
        Route::get('quotations/{quotation}/edit', [QuotationController::class, 'edit'])->name('quotations.edit');
        Route::put('quotations/{quotation}', [QuotationController::class, 'update'])->name('quotations.update');
        Route::delete('quotations/{quotation}', [QuotationController::class, 'destroy'])->name('quotations.destroy');
        Route::post('quotations/{quotation}/submit', [QuotationController::class, 'submit'])->name('quotations.submit');
        Route::put('quotations/{quotation}/hand-edits', [QuotationController::class, 'saveHandEdits'])
            ->middleware(['feature_enabled:MANUAL_QUOTATION_CREATION', 'throttle:30,1'])
            ->name('quotations.hand-edits.save');
        Route::delete('quotations/{quotation}/hand-edits', [QuotationController::class, 'dropHandEdits'])
            ->middleware(['feature_enabled:MANUAL_QUOTATION_CREATION', 'throttle:30,1'])
            ->name('quotations.hand-edits.drop');
        Route::post('quotations/{quotation}/unlock', [QuotationController::class, 'unlock'])
            ->middleware('feature_enabled:MANUAL_QUOTATION_CREATION')
            ->name('quotations.unlock');
        Route::post('quotations/{quotation}/revise', [QuotationController::class, 'revise'])
            ->middleware('feature_enabled:MANUAL_QUOTATION_CREATION')
            ->name('quotations.revise');
        Route::post('quotations/{quotation}/send', [QuotationController::class, 'send'])->name('quotations.send');
        Route::post('quotations/{quotation}/email', [QuotationController::class, 'emailCustomer'])
            ->middleware(['feature_enabled:QUOTATION_EMAIL', 'throttle:10,1'])
            ->name('quotations.email');
        Route::post('quotations/{quotation}/accept', [QuotationController::class, 'accept'])->name('quotations.accept');
        Route::post('quotations/{quotation}/reopen', [QuotationController::class, 'reopen'])->name('quotations.reopen');
        Route::post('quotations/{quotation}/duplicate', [QuotationController::class, 'duplicate'])->name('quotations.duplicate');
        Route::get('quotations/{quotation}/print', [QuotationController::class, 'print'])->name('quotations.print');
        Route::get('quotations/{quotation}/pdf', [QuotationController::class, 'pdf'])->name('quotations.pdf');
        Route::get('quotations/{quotation}/pdf/download', [QuotationController::class, 'pdfDownload'])->name('quotations.pdf.download');
        // Background download: the queue worker renders, the page polls (?export=<id>).
        Route::post('quotations/{quotation}/pdf/export', [QuotationController::class, 'pdfExportStart'])->middleware('throttle:20,1')->name('quotations.pdf.export.start');
        Route::get('quotations/{quotation}/pdf/export', [QuotationController::class, 'pdfExportStatus'])->name('quotations.pdf.export.status');
        Route::get('quotations/{quotation}/pdf/export/download', [QuotationController::class, 'pdfExportDownload'])->name('quotations.pdf.export.download');
        Route::delete('quotations/{quotation}/pdf/export', [QuotationController::class, 'pdfExportCancel'])->name('quotations.pdf.export.cancel');
        Route::post('quotations/{quotation}/links', [QuotationController::class, 'createLink'])
            ->middleware('feature_enabled:SECURE_QUOTATION_LINKS')
            ->name('quotations.links.store');
        Route::delete('quotations/{quotation}/links/{link}', [QuotationController::class, 'revokeLink'])
            ->middleware('feature_enabled:SECURE_QUOTATION_LINKS')
            ->name('quotations.links.destroy');

        // Layouts (Manage Quotations → Layouts), shared by the department.
        // Quotation profile (Manage Quotations → Quotation profile, P5): the salesman's own only.
        Route::get('quotation-profile', [SalesProfileController::class, 'show'])->name('quotation-profile');
        Route::middleware('feature_enabled:MANUAL_QUOTATION_CREATION')->group(function (): void {
            Route::put('quotation-profile', [SalesProfileController::class, 'update'])->name('quotation-profile.update');
            Route::put('quotation-profile/terms', [SalesProfileController::class, 'saveTerms'])
                ->middleware('throttle:30,1')
                ->name('quotation-profile.terms');
            Route::put('quotation-profile/logo', [SalesProfileController::class, 'saveLogo'])
                ->middleware('throttle:30,1')
                ->name('quotation-profile.logo');
        });

        Route::get('layouts', [QuotationLayoutController::class, 'index'])->name('layouts.index');
        Route::middleware('feature_enabled:MANUAL_QUOTATION_CREATION')->group(function (): void {
            Route::get('layouts/create', [QuotationLayoutController::class, 'create'])->name('layouts.create');
            Route::post('layouts', [QuotationLayoutController::class, 'store'])->name('layouts.store');
            Route::get('layouts/{layout}/edit', [QuotationLayoutController::class, 'edit'])->name('layouts.edit');
            Route::put('layouts/{layout}', [QuotationLayoutController::class, 'update'])->name('layouts.update');
            Route::post('layouts/{layout}/default', [QuotationLayoutController::class, 'setDefault'])->name('layouts.default');
            Route::post('layouts/{layout}/duplicate', [QuotationLayoutController::class, 'duplicate'])->name('layouts.duplicate');
            Route::post('layouts/{layout}/restore', [QuotationLayoutController::class, 'restore'])->name('layouts.restore');
            Route::delete('layouts/{layout}', [QuotationLayoutController::class, 'destroy'])->name('layouts.destroy');
        });

        // Annexure library (Manage Quotations → Annexures), shared by the department.
        Route::get('annexures', [AnnexureController::class, 'index'])->name('annexures.index');
        Route::get('annexures/list', [AnnexureController::class, 'list'])->name('annexures.list');
        Route::middleware('feature_enabled:MANUAL_QUOTATION_CREATION')->group(function (): void {
            Route::post('annexures', [AnnexureController::class, 'store'])->name('annexures.store');
            Route::delete('annexures/{annexure}', [AnnexureController::class, 'destroy'])->name('annexures.destroy');
        });

        // Items library (Manage Quotations → Items, P7). Static segments first.
        Route::get('items', [ItemController::class, 'index'])->name('items.index');
        Route::get('items/search', [ItemController::class, 'search'])->middleware('throttle:120,1')->name('items.search');
        Route::get('items/templates', [ItemSettingsController::class, 'templates'])->name('items.templates');
        Route::get('items/fields', [ItemSettingsController::class, 'fields'])->name('items.fields');
        Route::middleware('feature_enabled:MANUAL_QUOTATION_CREATION')->group(function (): void {
            Route::get('items/create', [ItemController::class, 'create'])->name('items.create');
            Route::post('items', [ItemController::class, 'store'])->name('items.store');
            Route::post('items/from-line', [ItemController::class, 'storeFromLine'])
                ->middleware('throttle:30,1')
                ->name('items.from-line');
            Route::post('items/delete', [ItemController::class, 'destroy'])->name('items.destroy');
            Route::post('items/delete-category', [ItemController::class, 'destroyCategory'])
                ->middleware('throttle:6,1')
                ->name('items.destroy-category');
            Route::post('items/undo-delete', [ItemController::class, 'undoDelete'])->name('items.undo-delete');
            // Import items from Excel or CSV (P7.7): preview, import, sample file.
            Route::middleware(['feature_enabled:CSV_IMPORT', 'throttle:20,1'])->group(function (): void {
                Route::get('items/import/sample', [ItemImportController::class, 'sample'])->name('items.import.sample');
                Route::post('items/import/preview', [ItemImportController::class, 'preview'])->name('items.import.preview');
                Route::post('items/import', [ItemImportController::class, 'store'])->name('items.import');
            });
            Route::get('items/{item}/edit', [ItemController::class, 'edit'])->name('items.edit');
            Route::put('items/{item}', [ItemController::class, 'update'])->name('items.update');
            Route::post('items/{item}/archive', [ItemController::class, 'archive'])->name('items.archive');
            Route::post('items/{item}/restore', [ItemController::class, 'restore'])->name('items.restore');

            Route::post('spec-templates', [ItemSettingsController::class, 'storeTemplate'])->name('spec-templates.store');
            Route::post('spec-templates/starters', [ItemSettingsController::class, 'starterTemplates'])->name('spec-templates.starters');
            Route::put('spec-templates/{template}', [ItemSettingsController::class, 'updateTemplate'])->name('spec-templates.update');
            Route::delete('spec-templates/{template}', [ItemSettingsController::class, 'destroyTemplate'])->name('spec-templates.destroy');

            Route::post('spec-fields', [ItemSettingsController::class, 'storeField'])->name('spec-fields.store');
            Route::put('spec-fields/{field}', [ItemSettingsController::class, 'updateField'])->name('spec-fields.update');
            Route::post('spec-fields/{field}/archive', [ItemSettingsController::class, 'archiveField'])->name('spec-fields.archive');
            Route::post('spec-fields/{field}/values', [ItemSettingsController::class, 'storeValue'])->name('spec-fields.values.store');
            Route::put('spec-fields/{field}/values/{value}', [ItemSettingsController::class, 'updateValue'])->name('spec-fields.values.update');
        });
        Route::get('items/{item}/json', [ItemController::class, 'json'])->name('items.json');

        // Customers.
        Route::get('customers', [CustomerController::class, 'index'])->name('customers.index');
        Route::get('customers/search', [CustomerController::class, 'searchJson'])->name('customers.search');
        Route::post('customers', [CustomerController::class, 'store'])->name('customers.store');
        Route::post('customers/json', [CustomerController::class, 'storeJson'])->name('customers.store.json');
        Route::get('customers/{customer}/json', [CustomerController::class, 'showJson'])->name('customers.show.json');
        Route::put('customers/{customer}', [CustomerController::class, 'update'])->name('customers.update');
        Route::post('customers/{customer}/archive', [CustomerController::class, 'archive'])
            ->middleware('throttle:60,1')->name('customers.archive');
        Route::post('customers/{customer}/restore', [CustomerController::class, 'restore'])
            ->middleware('throttle:60,1')->name('customers.restore');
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

        // Leads (P9): department-wide; reading needs leads.view, changes leads.manage.
        Route::get('leads', [LeadController::class, 'index'])->name('leads.index');
        Route::get('leads/{lead}/json', [LeadController::class, 'show'])->name('leads.show');
        Route::middleware('throttle:60,1')->group(function (): void {
            Route::post('leads', [LeadController::class, 'store'])->name('leads.store');
            Route::put('leads/{lead}', [LeadController::class, 'update'])->name('leads.update');
            Route::post('leads/{lead}/status', [LeadController::class, 'setStatus'])->name('leads.status');
            Route::post('leads/{lead}/follow-up', [LeadController::class, 'followUp'])->name('leads.follow-up');
            Route::post('leads/{lead}/follow-up/done', [LeadController::class, 'followUpDone'])->name('leads.follow-up.done');
            Route::post('leads/{lead}/activities', [LeadController::class, 'addActivity'])->name('leads.activities');
        });

        // Follow-ups.
        // Messages with the department admins.
        Route::get('messages', [MessageController::class, 'index'])->name('messages.index');
        Route::post('messages', [MessageController::class, 'store'])->middleware('throttle:30,1')->name('messages.store');

        Route::get('follow-ups', [FollowUpController::class, 'index'])->name('follow-ups.index');
        Route::post('follow-ups', [FollowUpController::class, 'store'])->name('follow-ups.store');
        Route::post('follow-ups/{followUp}/complete', [FollowUpController::class, 'complete'])->name('follow-ups.complete');
        Route::post('follow-ups/{followUp}/reschedule', [FollowUpController::class, 'reschedule'])
            ->middleware('throttle:60,1')
            ->name('follow-ups.reschedule');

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
        Route::post('{quotation}/return', [QuotationController::class, 'returnToDraft'])->name('return');
    });
