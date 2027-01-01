import { NextResponse, type NextRequest } from "next/server";

/** On the hosted demo, gives each browser a random ID so visitors never see each other's sheets. */
export function proxy(request: NextRequest) {
  const response = NextResponse.next();
  if ((process.env.DATABASE_URL || process.env.VERCEL) && !request.cookies.has("workspace")) {
    response.cookies.set("workspace", crypto.randomUUID(), { httpOnly: true, secure: true, sameSite: "lax", maxAge: 60 * 60 * 24 * 7 });
  }
  return response;
}
export const config = { matcher: ["/", "/review", "/records", "/export/:path*"] };
