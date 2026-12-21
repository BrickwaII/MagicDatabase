import { withAuth } from "next-auth/middleware";

export default withAuth({ pages: { signIn: "/login" } });

// Everything except the login page, auth endpoints and static files needs a session.
export const config = {
  matcher: ["/((?!login|privacy|invite|api/auth|_next/static|_next/image|favicon.ico).*)"],
};
