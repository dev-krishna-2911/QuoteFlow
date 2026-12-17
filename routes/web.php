<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use Laravel\Fortify\Contracts\LoginResponse;

// The site opens on the login page; someone already signed in goes to their own dashboard.
Route::get('/', fn (Request $request) => $request->user() === null
    ? redirect()->route('login')
    : app(LoginResponse::class)->toResponse($request))->name('home');

Route::middleware(['auth', 'verified'])->group(function () {
    Route::inertia('dashboard', 'dashboard')->name('dashboard');
});

require __DIR__.'/settings.php';
require __DIR__.'/super-admin.php';
require __DIR__.'/department-admin.php';
require __DIR__.'/sales-executive.php';
