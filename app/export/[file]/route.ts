import { getDb } from "../../../lib/db.ts";
import { companiesCsv, contactsCsv, reportMarkdown } from "../../../lib/export.ts";
import { listCompanies, listContacts, loadWorkspace } from "../../../lib/store.ts";

export async function GET(_: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const db = await getDb();
  const body = file === "companies.csv" ? companiesCsv(await listCompanies(db))
    : file === "contacts.csv" ? contactsCsv(await listContacts(db))
    : file === "report.md" ? reportMarkdown(await loadWorkspace(db, false)) : null;
  if (body === null) return new Response("Not found", { status: 404 });
  return new Response(body, { headers: { "content-type": `${file.endsWith(".csv") ? "text/csv" : "text/markdown"}; charset=utf-8`, "content-disposition": `attachment; filename="${file}"` } });
}
