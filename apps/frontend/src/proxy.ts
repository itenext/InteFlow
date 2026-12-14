import { NextResponse, type NextRequest } from 'next/server';

const REFRESH_COOKIE = 'inteflow_rt';

/**
 * Sends visitors without a session cookie to the sign-in page before any
 * page renders. This is a convenience only: the API checks every request.
 */
export function proxy(request: NextRequest) {
  if (request.cookies.has(REFRESH_COOKIE)) {
    return NextResponse.next();
  }
  const login = new URL('/login', request.url);
  const next = request.nextUrl.pathname + request.nextUrl.search;
  if (next !== '/' && next !== '/dashboard') {
    login.searchParams.set('next', next);
  }
  return NextResponse.redirect(login);
}

export const config = {
  // Every page except sign-in, the API, Next.js internals and static files.
  matcher: ['/((?!login|api/|_next/|favicon.ico|.*\\.[a-zA-Z0-9]+$).*)'],
};
