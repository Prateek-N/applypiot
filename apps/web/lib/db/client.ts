import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";

type Db = ReturnType<typeof makeDb>;

function makeDb() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  return drizzle(neon(url), { schema, casing: "snake_case" });
}

let _db: Db | undefined;

/** Lazily created so `next build` works without a database. */
export const db = new Proxy({} as Db, {
  get(_target, prop) {
    _db ??= makeDb();
    return Reflect.get(_db, prop, _db);
  },
});

export { schema };
