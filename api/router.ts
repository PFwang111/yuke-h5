import { createRouter, publicQuery } from "./middleware";
import { authRouter } from "./routers/auth";
import { studentRouter } from "./routers/student";
import { coachRouter } from "./routers/coach";
import { mediaRouter } from "./routers/media";
import { adminRouter } from "./routers/admin";

export const appRouter = createRouter({
  ping: publicQuery.query(() => ({ ok: true, ts: Date.now() })),
  auth: authRouter,
  student: studentRouter,
  coach: coachRouter,
  media: mediaRouter,
  admin: adminRouter,
});

export type AppRouter = typeof appRouter;
