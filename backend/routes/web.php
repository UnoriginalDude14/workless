<?php

use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    return view('welcome');
});

/*
 * Laravel's auth middleware redirects unauthenticated browser requests to the
 * named `login` route. This backend has no HTML login page (the Next.js app
 * owns that), and without the name the middleware raised RouteNotFoundException
 * — a 500 instead of a 401. Answering JSON keeps the API honest.
 */
Route::get('/login', fn () => response()->json(['message' => 'Unauthenticated.'], 401))->name('login');
