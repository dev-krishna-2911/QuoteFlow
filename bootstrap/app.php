<?php

use App\Http\Middleware\EnsureAccountActive;
use App\Http\Middleware\EnsureDepartmentAdmin;
use App\Http\Middleware\EnsureDepartmentOperational;
use App\Http\Middleware\EnsureFeatureEnabled;
use App\Http\Middleware\EnsureSalesExecutive;
use App\Http\Middleware\EnsureSuperAdmin;
use App\Http\Middleware\HandleAppearance;
use App\Http\Middleware\HandleInertiaRequests;
use App\Http\Middleware\SecurityHeaders;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Middleware\AddLinkHeadersForPreloadedAssets;
use Illuminate\Http\Request;
use Illuminate\Session\TokenMismatchException;
use Illuminate\Support\Facades\Auth;
use Inertia\Inertia;
use Symfony\Component\HttpKernel\Exception\HttpException;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->encryptCookies(except: ['appearance', 'sidebar_state']);

        $middleware->web(append: [
            SecurityHeaders::class,
            EnsureAccountActive::class,
            HandleAppearance::class,
            HandleInertiaRequests::class,
            AddLinkHeadersForPreloadedAssets::class,
        ]);

        // A signed-in user opening /login goes to their own module via "/", not the starter /dashboard.
        $middleware->redirectUsersTo('/');

        $middleware->alias([
            'super_admin' => EnsureSuperAdmin::class,
            'department_admin' => EnsureDepartmentAdmin::class,
            'department_operational' => EnsureDepartmentOperational::class,
            'sales_executive' => EnsureSalesExecutive::class,
            'feature_enabled' => EnsureFeatureEnabled::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );

        // Expired page token (419 "Page Expired"), e.g. a tab left open past the
        // session lifetime on a plain-http address that sends no Sec-Fetch-Site.
        // Laravel has already turned TokenMismatchException into a 419 HttpException here.
        $exceptions->render(function (HttpException $e, Request $request) {
            if (! $e->getPrevious() instanceof TokenMismatchException || $request->expectsJson()) {
                return null;
            }

            // Logout is what the user asked for: finish it instead of erroring.
            if ($request->routeIs('logout')) {
                Auth::guard('web')->logout();
                $request->session()->invalidate();
                $request->session()->regenerateToken();
                Inertia::clearHistory();

                return redirect()->route('login', [], 303);
            }

            // The session behind the page is gone: back to login with the reason.
            if (Auth::guard('web')->guest()) {
                return redirect()->route('login', [], 303)
                    ->with('status', __('Your session has expired. Please sign in again.'));
            }

            return null;
        });
    })->create();
