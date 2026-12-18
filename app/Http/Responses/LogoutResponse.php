<?php

namespace App\Http\Responses;

use Illuminate\Http\JsonResponse;
use Inertia\Inertia;
use Laravel\Fortify\Contracts\LogoutResponse as LogoutResponseContract;
use Symfony\Component\HttpFoundation\Response;

/**
 * Fortify's logout response, plus an instruction to the browser to drop the
 * encryption key for Inertia's page history. Without it, pressing Back after
 * logout would redraw the previous page (and its data) from history.state
 * without asking the server. Fortify has already logged the user out,
 * invalidated the session and rotated the CSRF token before this runs.
 */
class LogoutResponse implements LogoutResponseContract
{
    public function toResponse($request): Response|JsonResponse
    {
        Inertia::clearHistory();

        return $request->wantsJson()
            ? new JsonResponse('', 204)
            : redirect()->route('home');
    }
}
