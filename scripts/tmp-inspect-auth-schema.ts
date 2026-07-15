import "dotenv/config";
import { sql } from "drizzle-orm";
import { db } from "../db";

async function main() {
  const schemas = await db.execute(
    sql`SELECT schema_name FROM information_schema.schemata ORDER BY schema_name`
  );
  console.log("schemas:", schemas.rows.map((r) => r.schema_name));

  const tables = await db.execute(
    sql`SELECT table_schema, table_name FROM information_schema.tables
        WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
        ORDER BY table_schema, table_name`
  );
  console.log("tables:");
  for (const t of tables.rows) console.log(` ${t.table_schema}.${t.table_name}`);
}

main().then(() => process.exit(0));
