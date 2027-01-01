import { withAuth } from "next-auth/middleware";

export default withAuth({ pages: { signIn: "/login" } });

// Everything except the login page, auth endpoints and static files needs a session.
export const config = {
  matcher: ["/((?!login|privacy|invite|join|api/auth|_next/static|_next/image|favicon.ico|icon.svg|apple-icon.png|app-icon-|manifest.webmanifest).*)"],
};
