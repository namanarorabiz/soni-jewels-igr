import { createRoot } from "react-dom/client";
import { useEffect, useState, lazy, Suspense } from "react";
import {
  LayoutDashboard,
  FilePlus2,
  History,
  CalendarDays,
  Plus,
  ArrowRight,
  X,
  FileText,
  CalendarCheck,
  IndianRupee,
  ChartNoAxesCombined,
  Wallet,
  Hash,
  Eye,
  Download,
  Printer,
  Copy,
  Ban,
  CheckCircle2,
  Info,
  ReceiptText,
  Settings as Cog,
  LogOut,
} from "lucide-react";
import { api, download, pretty } from "./ui";
import { Business, Editor } from "./Forms";
import { AuthPanel } from "./Auth";
import {
  defaults,
  fresh,
  ready,
  calculate,
  draft,
  fy,
  rs,
  today,
  type Invoice,
  type Draft,
} from "./core";
import "@fontsource-variable/dm-sans";
import "@fontsource/cormorant-garamond/latin-600.css";
import "./style.css";
const Preview = lazy(() => import("./Preview"));
const pages = [
  "Dashboard",
  "Create Bill",
  "Previous Bills",
  "Business Settings",
];
const icons = [LayoutDashboard, FilePlus2, History, Cog];
const blank = { q: "", date: "", month: "", from: "", to: "", status: "", type: "" };
type Row = {
  id: string;
  invoice_number: string;
  invoice_date: string;
  customer_name: string;
  customer_phone: string;
  grand_total: number;
  gst: number;
  taxable_amount: number;
  status: string;
  cancellation_reason: string;
  document_type: string;
};
type Data = {
  rows: Row[];
  count: number;
  daily: number;
  billing: number;
  monthly: number;
  total: number;
  next: string;
  gst: number;
  taxable: number;
};
function Logo() {
  return (
    <div className="brand">
      <svg
        viewBox="0 0 100 65"
        width="78"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        {[-1, 1].map((n) => (
          <g key={n} transform={"translate(50 58) scale(" + n + " 1)"}>
            <path d="M0 0 Q-20 -19 0 -52 Q20 -19 0 0 M0 0 Q-21 -5 -28 -39 Q-3 -31 0 0 M0 0 Q-31 2 -44 -24 Q-13 -25 0 0 M0 0 Q-26 9 -41 -6 Q-18 -10 0 0" />
            <path d="M-23 -47l3 -5 3 5-3 5z" fill="currentColor" />
          </g>
        ))}
      </svg>
      SONI<span>JEWELS</span>
    </div>
  );
}
function MainApp({ username, logout }: { username: string; logout: () => void }) {
  const [page, setPage] = useState(0),
    [s, setSettings] = useState(defaults),
    [edit, setEdited] = useState(defaults),
    [d, setDraft] = useState(() => fresh(defaults)),
    [dirty, setDirty] = useState(false),
    [loaded, setLoaded] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [notice, setNotice] = useState(true),
    [data, setData] = useState<Data>(),
    [next, setNumber] = useState(""),
    [filter, setFilter] = useState(blank),
    [pg, setPageNumber] = useState(1),
    [tick, setRefresh] = useState(0),
    [view, setPreview] = useState<Invoice>(),
    [print, setPrint] = useState(false),
    [success, setSuccess] = useState<Invoice>();
  const query = new URLSearchParams({ ...filter, page: String(pg) }).toString();
  function warn(e: unknown) {
    setMessage(e instanceof Error ? e.message : "Please retry");
  }
  async function run(fn: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      await fn();
    } catch (e) {
      warn(e);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    api("settings")
      .then((v) => {
        setSettings(v.s);
        setEdited(v.s);
        setDraft(fresh(v.s));
        setNumber(v.next);
        setLoaded(true);
        try {
          const raw = localStorage.getItem("soni-draft");
          if (raw) {
            const draft = JSON.parse(raw);
            if (
              typeof draft.key === "string" &&
              ["GST Invoice", "Bill of Supply", "Estimate"].includes(draft.kind) &&
              Array.isArray(draft.items) &&
              draft.items.length &&
              draft.items.every(
                (i: Draft["items"][number]) =>
                  typeof i?.rate === "string" && typeof i.qty === "string",
              ) &&
              ["round", "making", "cgst", "sgst", "igst"].every(
                (k) => typeof draft[k] === "string",
              )
            ) {
              setDraft(draft);
              setDirty(true);
              setMessage(
                "Unsaved draft recovered. Open Create Invoice to continue.",
              );
            }
          }
        } catch {
          setMessage("Draft recovery unavailable.");
        }
      })
      .catch(warn);
  }, []);
  useEffect(() => {
    let active = true;
    if (page === 0 || page === 2) {
      setData(undefined);
      const id = setTimeout(
        () =>
          api(page === 0 ? "dashboard" : "invoices?" + query)
            .then((v) => {
              if (active) setData(v);
            })
            .catch(warn),
        page === 2 ? 180 : 0,
      );
      return () => {
        active = false;
        clearTimeout(id);
      };
    }
    if (page === 1 && d.date)
      api("settings?date=" + d.date + "&kind=" + encodeURIComponent(d.kind))
        .then((v) => {
          if (active) setNumber(v.next);
        })
        .catch(warn);
    return () => {
      active = false;
    };
  }, [page, query, tick, d.date, d.kind]);
  useEffect(() => {
    function before(e: BeforeUnloadEvent) {
      if (dirty || s !== edit) {
        e.preventDefault();
        e.returnValue = true;
      }
    }
    window.addEventListener("beforeunload", before);
    return () => window.removeEventListener("beforeunload", before);
  }, [dirty, s, edit]);
  function change(v: Draft, flag = true) {
    setDraft(v);
    setDirty(flag);
    try {
      if (flag) localStorage.setItem("soni-draft", JSON.stringify(v));
      else localStorage.removeItem("soni-draft");
    } catch {
      setMessage("Browser draft storage unavailable.");
    }
  }
  function go(i: number, duplicating = false) {
    if (
      page === 1 &&
      dirty &&
      i !== 1 &&
      !confirm(
        "Leave the invoice editor? Unsaved changes will remain in this draft.",
      )
    )
      return;
    if (s !== edit && !confirm("Discard unsaved settings?")) return;
    setEdited(s);
    setPage(i);
    setPreview(undefined);
    setSuccess(undefined);
    setMessage("");
    setRefresh((n) => n + 1);
    window.scrollTo(0, 0);
    if (i === 1 && !dirty && !duplicating && page !== 1) setDraft(fresh(s));
    if (i === 2) {
      setFilter(blank);
      setPageNumber(1);
    }
  }
  function get(id: string) {
    return download("invoices/" + id + "/pdf");
  }
  function show(v: Invoice, print = false) {
    setPrint(print);
    setPreview(v);
    window.scrollTo(0, 0);
  }
  function save(dl: boolean) {
    run(async () => {
      const inv: Invoice = await api("invoices", d);
      change(fresh(s), false);
      setPreview(undefined);
      setSuccess(inv);
      setRefresh((n) => n + 1);
      window.scrollTo(0, 0);
      if (dl)
        try {
          await get(inv.id!);
        } catch {
          setMessage(
            "Invoice saved. Download failed. Retry here or from Recent Transactions.",
          );
        }
    });
  }
  function action(row: Row, kind: string) {
    run(async () => {
      if (kind === "Download PDF") return get(row.id);
      if (kind === "Cancel Bill") {
        const reason = prompt(
          "Reason for cancelling " + row.invoice_number + "?",
        );
        if (reason === null) return;
        if (!reason.trim()) throw Error("A cancellation reason is required.");
        if (confirm("Cancel this invoice permanently?")) {
          await api("invoices/" + row.id + "/cancel", { reason });
          setRefresh((n) => n + 1);
          setMessage("Invoice cancelled.");
        }
        return;
      }
      const inv: Invoice = await api("invoices/" + row.id);
      if (kind === "Duplicate as New Bill") {
        if (dirty && !confirm("Replace the existing draft?")) return;
        change({ ...inv.d, date: today(), key: crypto.randomUUID() });
        go(1, true);
      } else show(inv, kind === "Print Bill");
    });
  }
  const home = page === 0;
  const actions = [
    "View Bill",
    "Download PDF",
    "Print Bill",
    "Duplicate as New Bill",
    "Cancel Bill",
  ];
  const stats = data
    ? home
      ? ([
          ["Total Bills", data.count, FileText],
          ["Today's Bills", data.daily, CalendarCheck],
          ["Today’s Billing", rs(data.billing), IndianRupee],
          ["Monthly Billing", rs(data.monthly), ChartNoAxesCombined],
          ["Total Billing", rs(data.total), Wallet],
          ["Next Bill Number", data.next, Hash],
        ] as const)
      : ([
          ["Matching Invoices", data.count, FileText],
          ["Taxable Amount", rs(data.taxable), Wallet],
          ["GST Amount", rs(data.gst), ChartNoAxesCombined],
          ["Total Invoice Value", rs(data.total), IndianRupee],
        ] as const)
    : [];
  const create = (
    <button className="gold" onClick={() => go(1)}>
      <Plus />
      Create New Bill
    </button>
  );
  return (
    <>
      <nav inert={busy}>
        <Logo />
        {pages.map((v, i) => {
          const Icon = icons[i];
          return (
            <button
              key={v}
              className={page === i ? "selected" : ""}
              onClick={() => go(i)}
            >
              <Icon />
              <span>{v}</span>
              <small>
                {["Dashboard", "Create", "Transactions", "Settings"][i]}
              </small>
            </button>
          );
        })}
        <div className="navFoot">
          <span>✧</span> Financial Year {fy(today())}
        </div>
      </nav>
      <main inert={busy}>
        <header className="between">
          <h1>{view ? (view.d.kind === "Estimate" ? "Estimate Preview" : "Bill Preview") : pages[page]}</h1>
          <span>
            <CalendarDays />
            {new Date(today() + "T12:00:00").toLocaleDateString("en-GB", {
              weekday: "long",
              day: "numeric",
              month: "long",
              year: "numeric",
            })}
          </span>
        </header>
        {message && (
          <aside role="alert">
            {message}
            <button className="icon" onClick={() => setMessage("")}>
              <X />
            </button>
          </aside>
        )}
        {!loaded ? (
          <button onClick={() => location.reload()}>
            {message ? "Retry" : "Loading…"}
          </button>
        ) : view ? (
          <Suspense fallback="Loading preview…">
            <Preview
              inv={view}
              print={print}
              close={() => setPreview(undefined)}
              save={save}
              get={() => run(() => get(view.id!))}
            />
          </Suspense>
        ) : success ? (
          <section className="success">
            <CheckCircle2 size={54} />
            <h2>{success.d.kind === "Estimate" ? "Estimate Saved" : "Bill Issued"}</h2>
            <p>
              {success.number} · {success.d.name} · {rs(success.c.total)}
            </p>
            <button
              className="gold"
              onClick={() => run(() => get(success.id!))}
            >
              Download PDF
            </button>
            <button onClick={() => show(success, true)}>Print Invoice</button>
            <button onClick={() => go(1)}>Create Another Invoice</button>
            <button onClick={() => go(2)}>View Previous Bills</button>
          </section>
        ) : page === 3 ? (
          <Business
            s={edit}
            username={username}
            set={setEdited}
            backup={(p) => run(() => download(p))}
            changeRecovery={async (currentPassword, recoveryCode) => {
              await api("auth/recovery-code", { currentPassword, recoveryCode });
            }}
            save={() =>
              run(async () => {
                const v = await api("settings", edit, "PUT");
                setSettings(v);
                setEdited(v);
                if (!dirty) change(fresh(v), false);
                setMessage("Business settings saved.");
              })
            }
          />
        ) : (
          <>
            {home && (
              <div className="hero">
                <h2>SONI JEWELS</h2>
                <p>Invoice Management System</p>
                {create}
              </div>
            )}
            {!ready(s) && notice && page !== 2 && (
              <div className="notice">
                <Info />
                <span>
                  Complete your business settings to start issuing tax invoices.
                </span>
                <button className="link" onClick={() => go(3)}>
                  Complete Settings
                  <ArrowRight />
                </button>
                <button
                  className="icon"
                  title="Dismiss"
                  onClick={() => setNotice(false)}
                >
                  <X />
                </button>
              </div>
            )}
            {page === 1 && d.kind !== "Bill of Supply" && d.mode !== "No GST" && !(d.cgst && d.sgst && d.igst) && (
              <div className="notice">
                <Info />
                <span>Add the business GST rates in settings before previewing a GST bill or taxed estimate.</span>
                <button className="link" onClick={() => go(3)}>Open Settings <ArrowRight /></button>
              </div>
            )}
            {page === 1 ? (
              <Editor
                d={d}
                set={change}
                s={s}
                next={next}
                clear={() => {
                  if (!dirty || confirm("Clear this invoice draft?"))
                    change(fresh(s), false);
                }}
                preview={() => {
                  const valid = draft.safeParse(d);
                  if (!valid.success) {
                    setMessage(
                      valid.error.issues
                        .map((i) => i.path.join(" ") + " " + i.message)
                        .slice(0, 3)
                        .join(" • "),
                    );
                    return;
                  }
                  setMessage("");
                  show({
                    s,
                    d: valid.data,
                    c: calculate(valid.data, s),
                    number: next,
                  });
                }}
              />
            ) : (
              <>
                {!home && (
                  <section className="filters">
                    {Object.entries(filter).map(([k, v]) => {
                      const props = {
                        value: v,
                        onChange: (e: { target: { value: string } }) => {
                          setFilter({ ...filter, [k]: e.target.value });
                          setPageNumber(1);
                        },
                      };
                      return k === "q" ? (
                        <label key={k}>
                          <input
                            aria-label="Search previous bills"
                            placeholder="Bill number, customer or phone"
                            {...props}
                          />
                        </label>
                      ) : k === "type" ? (
                        <label key={k}>
                          Bill type
                          <select {...props}>
                            <option value="">All bill types</option>
                            <option>GST Invoice</option>
                            <option>Bill of Supply</option>
                            <option>Estimate</option>
                          </select>
                        </label>
                      ) : k === "status" ? (
                        <label key={k}>
                          Status
                          <select {...props}>
                            <option value="">All statuses</option>
                            <option>Issued</option>
                            <option>Cancelled</option>
                          </select>
                        </label>
                      ) : (
                        <label key={k}>
                          {k}
                          <input
                            type={k === "month" ? "month" : "date"}
                            {...props}
                          />
                        </label>
                      );
                    })}
                    <button
                      onClick={() => {
                        setFilter(blank);
                        setPageNumber(1);
                      }}
                    >
                      Reset
                    </button>
                    <button
                      className="gold"
                      onClick={() =>
                        run(() => download("invoices/export?" + query))
                      }
                    >
                      <Download />
                      Export CSV
                    </button>
                  </section>
                )}
                {!data ? (
                  <p>Loading invoices…</p>
                ) : (
                  <>
                    <div className={"stats " + (home ? "" : "four")}>
                      {stats.map(([title, value, Icon]) => (
                        <section key={title}>
                          <i>
                            <Icon />
                          </i>
                          <div>
                            {title}
                            <strong>{value}</strong>
                          </div>
                        </section>
                      ))}
                    </div>
                    <section className="transactions">
                      <div className="between">
                        <h2>
                          {home ? "Recent Bills" : "Previous Bills"}
                        </h2>
                        {home ? (
                          <button className="link" onClick={() => go(2)}>
                            View All Bills
                            <ArrowRight />
                          </button>
                        ) : (
                          create
                        )}
                      </div>
                      {data.rows.length ? (
                        <div className="table">
                          <table>
                            <thead>
                              <tr>
                                {[
                                  "Bill Number",
                                  ...(home ? [] : ["Type"]),
                                  "Customer Name",
                                  "Invoice Date",
                                  ...(home ? [] : ["Phone", "Taxable", "GST"]),
                                  "Total Amount",
                                  ...(home ? [] : ["Status"]),
                                  "Actions",
                                ].map((v) => (
                                  <th key={v}>{v}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {data.rows.map((r) => (
                                <tr key={r.id}>
                                  <td>
                                    {r.invoice_number}
                                    {home && r.status === "Cancelled" && (
                                      <small> Cancelled</small>
                                    )}
                                  </td>
                                  {!home && <td>{r.document_type}</td>}
                                  <td>{r.customer_name}</td>
                                  <td>{pretty(r.invoice_date)}</td>
                                  {!home && (
                                    <>
                                      <td>{r.customer_phone}</td>
                                      <td>{rs(r.taxable_amount)}</td>
                                      <td>{rs(r.gst)}</td>
                                    </>
                                  )}
                                  <td>
                                    <b>{rs(r.grand_total)}</b>
                                  </td>
                                  {!home && (
                                    <td>
                                      {r.status}
                                      <small>{r.cancellation_reason}</small>
                                    </td>
                                  )}
                                  <td>
                                    {[Eye, Download, Printer, Copy, Ban]
                                      .slice(
                                        0,
                                        home
                                          ? 2
                                          : r.status === "Cancelled"
                                            ? 4
                                            : 5,
                                      )
                                      .map((Icon, i) => (
                                        <button
                                          className="icon"
                                          title={actions[i]}
                                          key={i}
                                          onClick={() => action(r, actions[i])}
                                        >
                                          <Icon />
                                        </button>
                                      ))}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <div className="empty">
                          <i>
                            <ReceiptText />
                          </i>
                          <strong>
                            {home ? "No transactions yet" : "No invoices found"}
                          </strong>
                          {home
                            ? "Your recent invoices will appear here once created."
                            : "Try changing the filters or creating a new invoice."}
                        </div>
                      )}
                      {!home && data.count > 10 && (
                        <div className="between">
                          <button
                            disabled={pg === 1}
                            onClick={() => setPageNumber(pg - 1)}
                          >
                            Previous
                          </button>
                          Page {pg} of {Math.ceil(data.count / 10)}
                          <button
                            disabled={pg * 10 >= data.count}
                            onClick={() => setPageNumber(pg + 1)}
                          >
                            Next
                          </button>
                        </div>
                      )}
                    </section>
                  </>
                )}
              </>
            )}
          </>
        )}
      </main>
      {busy && <div className="busy">Please wait…</div>}
      <button className="logout" onClick={logout} title="Log out">
        <LogOut /> Log out
      </button>
    </>
  );
}
function App() {
  const [auth, setAuth] = useState({ checked: false, configured: false, authenticated: false, username: "" });
  const [authError, setAuthError] = useState("");
  async function refreshAuth() {
    try {
      const v = await api("auth/status");
      setAuth({ checked: true, configured: !!v.configured, authenticated: !!v.authenticated, username: v.username || "" });
      setAuthError("");
    } catch (e) {
      setAuthError(e instanceof Error ? e.message : "Could not check login.");
      setAuth({ checked: true, configured: false, authenticated: false, username: "" });
    }
  }
  useEffect(() => { void refreshAuth(); }, []);
  if (!auth.checked) return <main className="auth-shell">Checking secure login…</main>;
  if (!auth.authenticated)
    return <AuthPanel configured={auth.configured} error={authError} onAuth={refreshAuth} />;
  return <MainApp username={auth.username} logout={() => {
    void api("auth/logout", {}).catch(() => undefined).finally(() => setAuth({ checked: true, configured: true, authenticated: false, username: "" }));
  }} />;
}
createRoot(document.getElementById("root")!).render(<App />);
