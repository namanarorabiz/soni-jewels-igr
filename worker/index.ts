import { z } from "zod";
import {
  calculate,
  defaults,
  draft,
  fy,
  ready,
  scaled,
  documentSerial,
  sequenceScope,
  settings,
  states,
  today,
  type Settings,
  type Invoice,
  type Draft,
} from "../src/core";
import { pdf } from "./pdf";

type Env = { DB: D1Database; ASSETS: Fetcher; LIMIT: RateLimit };
const json = Response.json.bind(Response);
const encoder = new TextEncoder();
const SESSION_SECONDS = 7 * 24 * 60 * 60;

function hex(bytes: Uint8Array) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function fromHex(value: string) {
  return new Uint8Array(value.match(/.{2}/g)?.map((v) => parseInt(v, 16)) ?? []);
}

async function digest(value: string) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))));
}

async function hashSecret(value: string, salt = hex(crypto.getRandomValues(new Uint8Array(16)))) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(value), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: fromHex(salt), iterations: 100000, hash: "SHA-256" },
    key,
    256,
  );
  return { salt, hash: hex(new Uint8Array(bits)) };
}

function cookieToken(req: Request) {
  return req.headers.get("Cookie")?.split(";").map((v) => v.trim()).find((v) => v.startsWith("soni_session="))?.slice("soni_session=".length) || "";
}

function cookie(value: string, url: URL) {
  return "soni_session=" + value + "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" + (value ? SESSION_SECONDS : 0) + (url.protocol === "https:" ? "; Secure" : "");
}

async function sessionResponse(DB: D1Database, url: URL) {
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const expires = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  await DB.prepare("INSERT INTO auth_sessions(token_hash,expires_at) VALUES (?,?)").bind(await digest(token), expires).run();
  return json({ ok: true }, { headers: { "Set-Cookie": cookie(token, url) } });
}

async function isAuthenticated(req: Request, DB: D1Database) {
  const token = cookieToken(req);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return false;
  const found = await DB.prepare("SELECT 1 ok FROM auth_sessions WHERE token_hash=? AND expires_at>? LIMIT 1")
    .bind(await digest(token), Math.floor(Date.now() / 1000)).first();
  return !!found;
}

function recoveryValue(value: string) {
  return value.trim().toUpperCase().replace(/[\s-]/g, "");
}

function fail(message: string, status = 400): never {
  throw json({ error: message }, { status });
}

function file(data: BodyInit, type: string, name: string) {
  return new Response(data, {
    headers: {
      "Content-Type": type,
      "Content-Disposition": 'attachment; filename="' + name + '"',
    },
  });
}

type Row = {
  invoice_number: string;
  id: string;
  business_snapshot: string;
  invoice_snapshot: string;
  status: string;
  cancellation_reason: string;
};

function read(r: Row): Invoice {
  return {
    ...JSON.parse(r.invoice_snapshot),
    s: JSON.parse(r.business_snapshot),
    number: r.invoice_number,
    id: r.id,
    status: r.status,
    reason: r.cancellation_reason,
  };
}

async function api(req: Request, env: Env, url: URL) {
  const { DB } = env;
  const route = req.method + " " + url.pathname.slice(5),
    params = Object.fromEntries(url.searchParams);
  const sql = (q: string, ...args: unknown[]) => DB.prepare(q).bind(...args);

  async function body() {
    if (!req.headers.get("content-type")?.startsWith("application/json"))
      fail("Expected JSON", 415);
    if (Number(req.headers.get("Content-Length")) > 500000)
      fail("Request too large", 413);
    const raw = await req.text();
    if (raw.length > 250000) fail("Request too large", 413);
    try {
      return JSON.parse(raw);
    } catch {
      fail("Invalid JSON");
    }
  }

  if (route === "GET auth/status") {
    const user = await sql("SELECT username FROM app_user WHERE id=1").first<{ username: string }>();
    const authenticated = !!user && await isAuthenticated(req, DB);
    return json({ configured: !!user, authenticated, username: authenticated ? user?.username || "" : "" });
  }

  if (route === "POST auth/setup") {
    const input = z.object({
      username: z.string().trim().min(3).max(60).regex(/^[A-Za-z0-9._-]+$/),
      password: z.string().min(8).max(128),
      recoveryCode: z.string().min(8).max(128),
    }).parse(await body());
    if (await sql("SELECT 1 ok FROM app_user WHERE id=1").first()) fail("The shopkeeper login is already set up.", 409);
    const password = await hashSecret(input.password);
    const recoveryValueNormalized = recoveryValue(input.recoveryCode);
    if (recoveryValueNormalized.length < 8) fail("Recovery code must contain at least 8 non-space characters.");
    const recovery = await hashSecret(recoveryValueNormalized);
    try {
      await DB.batch([
        sql("INSERT INTO app_user(id,username,password_salt,password_hash,recovery_salt,recovery_hash) VALUES (1,?,?,?,?,?)", input.username, password.salt, password.hash, recovery.salt, recovery.hash),
        sql("INSERT INTO audit_logs(action,details) VALUES ('Login setup','Single shopkeeper account')"),
      ]);
    } catch (e) {
      if (await sql("SELECT 1 ok FROM app_user WHERE id=1").first()) fail("The shopkeeper login is already set up.", 409);
      throw e;
    }
    return sessionResponse(DB, url);
  }

  if (route === "POST auth/login") {
    const input = z.object({ username: z.string().trim().min(1).max(60), password: z.string().min(1).max(128) }).parse(await body());
    const user = await sql("SELECT username,password_salt,password_hash FROM app_user WHERE id=1 AND username=?").bind(input.username).first<{ username: string; password_salt: string; password_hash: string }>();
    const checked = user ? await hashSecret(input.password, user.password_salt) : null;
    if (!user || checked?.hash !== user.password_hash) fail("Username or password is incorrect.", 401);
    await sql("DELETE FROM auth_sessions WHERE expires_at<=?", Math.floor(Date.now() / 1000)).run();
    return sessionResponse(DB, url);
  }

  if (route === "POST auth/recover") {
    const input = z.object({ username: z.string().trim().min(1).max(60), recoveryCode: z.string().min(8).max(128), newPassword: z.string().min(8).max(128) }).parse(await body());
    const user = await sql("SELECT username,recovery_salt,recovery_hash FROM app_user WHERE id=1 AND username=?").bind(input.username).first<{ username: string; recovery_salt: string; recovery_hash: string }>();
    const normalizedCode = recoveryValue(input.recoveryCode);
    if (normalizedCode.length < 8) fail("Recovery code must contain at least 8 non-space characters.");
    const checked = user ? await hashSecret(normalizedCode, user.recovery_salt) : null;
    if (!user || checked?.hash !== user.recovery_hash) fail("Username or recovery code is incorrect.", 401);
    const password = await hashSecret(input.newPassword);
    await DB.batch([
      sql("UPDATE app_user SET password_salt=?,password_hash=?,updated_at=CURRENT_TIMESTAMP WHERE id=1", password.salt, password.hash),
      sql("DELETE FROM auth_sessions"),
      sql("INSERT INTO audit_logs(action,details) VALUES ('Password recovered','Recovery code')"),
    ]);
    return json({ ok: true });
  }

  if (route === "POST auth/recovery-code") {
    const input = z.object({ currentPassword: z.string().min(1).max(128), recoveryCode: z.string().min(8).max(128) }).parse(await body());
    const user = await sql("SELECT password_salt,password_hash FROM app_user WHERE id=1").first<{ password_salt: string; password_hash: string }>();
    const checked = user ? await hashSecret(input.currentPassword, user.password_salt) : null;
    if (!user || checked?.hash !== user.password_hash) fail("Current password is incorrect.", 401);
    const recoveryValueNormalized = recoveryValue(input.recoveryCode);
    if (recoveryValueNormalized.length < 8) fail("Recovery code must contain at least 8 non-space characters.");
    const recovery = await hashSecret(recoveryValueNormalized);
    await DB.batch([
      sql("UPDATE app_user SET recovery_salt=?,recovery_hash=?,updated_at=CURRENT_TIMESTAMP WHERE id=1", recovery.salt, recovery.hash),
      sql("INSERT INTO audit_logs(action,details) VALUES ('Recovery code changed','Business Settings')"),
    ]);
    return json({ ok: true });
  }

  if (route === "POST auth/logout") {
    const token = cookieToken(req);
    if (token) await sql("DELETE FROM auth_sessions WHERE token_hash=?", await digest(token)).run();
    return json({ ok: true }, { headers: { "Set-Cookie": cookie("", url) } });
  }

  const saved = await sql(
    "SELECT value FROM business_settings WHERE key='business'",
  ).first<string>("value");
  const s: Settings = saved ? JSON.parse(saved) : defaults;
  const date = today();

  async function next(day: string, kind: Draft["kind"] = "GST Invoice") {
    const last = await sql(
      "SELECT sequence_number FROM invoice_sequences WHERE financial_year=?",
      sequenceScope(s, day, kind),
    ).first<number>("sequence_number");
    return documentSerial(s, day, Math.max(+s.start, (last || 0) + 1), kind);
  }

  if (route === "GET settings")
    return json({
      s,
      next: await next(
        z.iso.date().parse(params.date ?? date),
        z.enum(["GST Invoice", "Bill of Supply", "Estimate"]).parse(params.kind ?? "GST Invoice"),
      ),
    });

  if (route === "PUT settings") {
    const value = settings.parse(await body());
    await DB.batch([
      sql(
        "INSERT OR REPLACE INTO business_settings(key,value) VALUES ('business',?)",
        JSON.stringify(value),
      ),
      sql(
        "INSERT INTO audit_logs(action,details) VALUES ('Settings updated','Business')",
      ),
    ]);
    return json(value);
  }

  const columns =
    "id,invoice_number,document_type,invoice_date,customer_name,customer_phone,taxable_amount,(cgst_amount+sgst_amount+igst_amount) gst,grand_total,status,cancellation_reason";

  if (route === "GET dashboard") {
    const stats = await sql(
      `SELECT count(*) count,count(*) FILTER(WHERE invoice_date=?) daily,
coalesce(sum(grand_total) FILTER(WHERE status='Issued' AND invoice_date=?),0) billing,
coalesce(sum(grand_total) FILTER(WHERE status='Issued' AND invoice_date LIKE ?),0) monthly,
coalesce(sum(grand_total) FILTER(WHERE status='Issued'),0) total FROM invoices`,
      date,
      date,
      date.slice(0, 7) + "%",
    ).first();
    return json({
      ...stats,
      next: await next(date),
      rows: (
        await sql(
          "SELECT " + columns + " FROM invoices ORDER BY rowid DESC LIMIT 5",
        ).all()
      ).results,
    });
  }

  if (route === "POST invoices") {
    const d = draft.parse(await body());
    function replay(previous: Row) {
      const original = read(previous);
      if (JSON.stringify(original.d) !== JSON.stringify(d))
        fail(
          "This draft was already issued as " +
            original.number +
            ". Check Recent Transactions before creating another invoice.",
          409,
        );
      return json(original);
    }
    const existing = await sql(
      "SELECT * FROM invoices WHERE idempotency_key=?",
      d.key,
    ).first<Row>();
    if (existing) return replay(existing);
    if (!ready(s))
      fail(
        "Complete business name, address, phone, state and GSTIN in Business Settings before issuing.",
      );
    const c = calculate(d, s);
    if (c.total <= 0 || c.total >= 1e13 || c.items.some((x) => x <= 0))
      fail(
        "Each product must be worth at least one paise. Check the invoice total.",
      );
    const id = crypto.randomUUID(),
      group = sequenceScope(s, d.date, d.kind);
    const values = [
      d.date,
      fy(d.date),
      d.name,
      d.address,
      d.phone,
      d.gstin,
      d.state,
      states[d.state],
      d.supply,
      d.transport,
      d.gr,
      d.transportPhone,
      c.subtotal,
      c.making,
      c.taxable,
      c.rates[0],
      c.cgst,
      c.rates[1],
      c.sgst,
      c.rates[2],
      c.igst,
      c.round,
      c.total,
      c.words,
      JSON.stringify(s),
      JSON.stringify({ d, c }),
      d.key,
    ];
    const items = d.items.map((i, k) => [
      k + 1,
      i.description,
      i.hsn,
      scaled(i.qty, 3),
      i.unit,
      scaled(i.rate),
      c.items[k],
    ]);
    try {
      const result = await DB.batch([
        sql(
          `INSERT INTO invoice_sequences(financial_year,sequence_number) VALUES (?,?) ON CONFLICT(financial_year) DO UPDATE SET sequence_number=max(sequence_number+1,excluded.sequence_number),updated_at=CURRENT_TIMESTAMP`,
          group,
          +s.start,
        ),
        sql(
          `INSERT INTO invoices(id,invoice_number,document_type,invoice_date,financial_year,customer_name,customer_address,customer_phone,customer_gstin,customer_state,customer_state_code,place_of_supply,transport,gr_number,transport_phone,subtotal,making_charges,taxable_amount,cgst_rate,cgst_amount,sgst_rate,sgst_amount,igst_rate,igst_amount,round_off,grand_total,amount_in_words,business_snapshot,invoice_snapshot,idempotency_key)
SELECT ?,? || printf('%04d',sequence_number),${values.map(() => "?")} FROM invoice_sequences WHERE financial_year=? RETURNING *`,
          id,
          documentSerial(s, d.date, 0, d.kind).slice(0, -4),
          d.kind,
          ...values,
          group,
        ),
        sql(
          `INSERT INTO invoice_items(invoice_id,serial_number,description,hsn_code,quantity,unit,rate,amount) SELECT ?,${[0, 1, 2, 3, 4, 5, 6].map((n) => "json_extract(value,'$[" + n + "]')")} FROM json_each(?)`,
          id,
          JSON.stringify(items),
        ),
        sql(
          "INSERT INTO audit_logs(invoice_id,action,details) VALUES (?,'Issued',?)",
          id,
          d.key,
        ),
      ]);
      return json(read(result[1].results[0] as Row), { status: 201 });
    } catch (e) {
      const previous = await sql(
        "SELECT * FROM invoices WHERE idempotency_key=?",
        d.key,
      ).first<Row>();
      if (previous) return replay(previous);
      throw e;
    }
  }

  if (route === "GET backup") {
    const names = [
      "business_settings",
      "invoices",
      "invoice_items",
      "invoice_sequences",
      "audit_logs",
    ];
    const data = await DB.batch(names.map((n) => sql("SELECT * FROM " + n)));
    return file(
      JSON.stringify(
        Object.fromEntries(names.map((n, i) => [n, data[i].results])),
      ),
      "application/json",
      "Soni-Jewels-" + date + ".json",
    );
  }

  if (route === "GET invoices" || route === "GET invoices/export") {
    const clauses = ["1"],
      args: string[] = [];
    function add(q: string, v: string) {
      clauses.push(q);
      args.push(v);
    }
    if (params.q)
      add(
        "instr(lower(invoice_number||' '||customer_name||' '||customer_phone),lower(?))>0",
        z.string().max(150).parse(params.q),
      );
    if (params.status)
      add("status=?", z.enum(["Issued", "Cancelled"]).parse(params.status));
    if (params.type)
      add("document_type=?", z.enum(["GST Invoice", "Bill of Supply", "Estimate"]).parse(params.type));
    for (const [key, op] of [
      ["date", "="],
      ["from", ">="],
      ["to", "<="],
    ])
      if (params[key])
        add("invoice_date" + op + "?", z.iso.date().parse(params[key]));
    if (params.month)
      add(
        "substr(invoice_date,1,7)=?",
        z
          .string()
          .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
          .parse(params.month),
      );
    const where = " FROM invoices WHERE " + clauses.join(" AND ");
    const query = "SELECT " + columns + where + " ORDER BY rowid DESC";
    if (route.endsWith("export")) {
      const rows = (await sql(query, ...args).all()).results;
      const escape = (v: unknown) => {
        const t = String(v ?? "");
        return (
          '"' +
          (/^\s*[=+@-]/.test(t) ? "'" : "") +
          t.replaceAll('"', '""') +
          '"'
        );
      };
      return file(
        "\uFEFFBill Type,Number,Date,Name,Phone,Taxable,GST,Total,Status,Reason\r\n" +
          rows
            .map((r) =>
              [
                r.document_type,
                r.invoice_number,
                r.invoice_date,
                r.customer_name,
                r.customer_phone,
                ...[r.taxable_amount, r.gst, r.grand_total].map((n) =>
                  (Number(n) / 100).toFixed(2),
                ),
                r.status,
                r.cancellation_reason,
              ]
                .map(escape)
                .join(","),
            )
            .join("\r\n"),
        "text/csv;charset=utf-8",
        "Invoices.csv",
      );
    }

    const page = z.coerce
      .number()
      .int()
      .min(1)
      .max(1e7)
      .parse(params.page ?? 1);
    const [summary, list] = await DB.batch([
      sql(
        "SELECT count(*) count,coalesce(sum(taxable_amount),0) taxable,coalesce(sum(cgst_amount+sgst_amount+igst_amount),0) gst,coalesce(sum(grand_total),0) total" +
          where,
        ...args,
      ),
      sql(query + " LIMIT 10 OFFSET ?", ...args, (page - 1) * 10),
    ]);
    return json({ ...(summary.results[0] as object), rows: list.results });
  }

  const match = /^\/api\/invoices\/([a-f0-9-]+)(?:\/(pdf|cancel))?$/.exec(
    url.pathname,
  );
  if (!match) fail("Unknown route", 404);
  const [, id, action] = match;
  if (action === "cancel" && req.method === "POST") {
    const { reason } = z
      .object({ reason: z.string().trim().min(1).max(300) })
      .parse(await body());
    const r = await sql(
      "UPDATE invoices SET status='Cancelled',cancellation_reason=?,cancelled_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='Issued'",
      reason,
      id,
    ).run();
    if (!r.meta.changes) fail("Invoice missing or already cancelled", 409);
    return json({ ok: true });
  }
  if (req.method !== "GET" || action === "cancel")
    fail("Method not allowed", 405);
  const row = await sql("SELECT * FROM invoices WHERE id=?", id).first<Row>();
  if (!row) fail("Invoice not found", 404);
  const invoice = read(row);
  if (action === "pdf")
    return file(
      (await pdf(invoice)) as BodyInit,
      "application/pdf",
      "Soni-Jewels-" + invoice.number.replace(/[^\w-]/g, "-") + ".pdf",
    );
  return json(invoice);
}

export default {
  async fetch(req: Request, env: Env) {
    let res: Response;
    try {
      const url = new URL(req.url);
      if (url.pathname.startsWith("/api/")) {
        if (
          (req.headers.has("origin") &&
            req.headers.get("origin") !== url.origin) ||
          req.headers.get("sec-fetch-site") === "cross-site" ||
          (req.method !== "GET" && !req.headers.has("origin"))
        )
          fail("Same-origin requests required", 403);
        if (
          !(
            await env.LIMIT.limit({
              key: req.headers.get("cf-connecting-ip") || "local",
            })
          ).success
        )
          fail("Too many requests. Try again in one minute.", 429);
        const route = req.method + " " + url.pathname.slice(5);
        const publicAuth = new Set([
          "GET auth/status",
          "POST auth/setup",
          "POST auth/login",
          "POST auth/recover",
        ]);
        if (!publicAuth.has(route) && !(await isAuthenticated(req, env.DB)))
          fail("Please sign in to use Soni Jewels.", 401);
        res = await api(req, env, url);
      } else {
        const asset = await env.ASSETS.fetch(req);
        res = new Response(asset.body, asset);
      }
    } catch (e) {
                 console.error(
        "Worker request failed:",
        e instanceof Error ? `${e.name}: ${e.message}` : String(e),
      );
      res =
        e instanceof Response
          ? e
          : e instanceof z.ZodError
            ? json(
                {
                  error: e.issues
                    .slice(0, 4)
                    .map((i) => i.path.join(".") + " " + i.message)
                    .join(" • "),
                },
                { status: 422 },
              )
            : json(
                { error: "Operation failed. Please retry." },
                { status: 500 },
              );
    }

    for (const [k, v] of Object.entries({
      "Cache-Control": new URL(req.url).pathname.startsWith("/assets/")
        ? "public,max-age=31536000,immutable"
        : "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy":
        "default-src 'self'; frame-ancestors 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob:; frame-src 'self' blob:; object-src 'self' blob:; base-uri 'none'",
    }))
      res.headers.set(k, v);

    return res;
  },
};
