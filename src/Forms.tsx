import { Download, Plus, Trash2, Eye, Save, FileJson } from "lucide-react";
import { useState } from "react";
import {
  type Draft,
  type Settings,
  fresh,
  calculate,
  structure,
  rs,
  states,
} from "./core";
import { Card, Field, fields } from "./ui";

export function Business({
  s,
  set,
  save,
  backup,
  username,
  changeRecovery,
}: {
  s: Settings;
  set: (v: Settings) => void;
  save: () => void;
  backup: (p: string) => void;
  username: string;
  changeRecovery: (currentPassword: string, recoveryCode: string) => Promise<void>;
}) {
  const f = fields(s, set);
  const [currentPassword, setCurrentPassword] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [recoveryMessage, setRecoveryMessage] = useState("");

  return (
    <>
      <Card title="Business Information">
        {f("name", "Business name *")}
        {f("gstin", "GSTIN *")}
        {f("address", "Registered business address *", "area")}
        {f("phone", "Primary phone *", "tel")}
        {f("alternate", "Alternate phone", "tel")}
        {f("email", "Email address", "email")}
        {f("pin", "PIN code")}
        {f("state", "State *")}
        <Field label="State code" value={states[s.state] || ""} />
        <small className="wide">* Required to issue a tax invoice</small>
      </Card>

      <Card title="Bank Details">
        {f("holder", "Account holder name")}
        {f("bank", "Bank name")}
        {f("account", "Bank account number")}
        {f("ifsc", "IFSC code")}
      </Card>

      <Card title="Login & Recovery">
        <Field label="Shopkeeper username" value={username} />
        <label className="wide">
          Current password
          <input
            type="password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
        </label>
        <label className="wide">
          New recovery code
          <input
            autoComplete="off"
            minLength={8}
            maxLength={128}
            value={recoveryCode}
            onChange={(e) => setRecoveryCode(e.target.value)}
          />
        </label>
        <small className="wide">
          Use at least 8 characters and store it safely. It is saved as a secure
          hash and cannot be viewed later.
        </small>
        {recoveryMessage && (
          <small className="wide" role="status">
            {recoveryMessage}
          </small>
        )}
        <button
          type="button"
          onClick={async () => {
            try {
              await changeRecovery(currentPassword, recoveryCode);
              setCurrentPassword("");
              setRecoveryCode("");
              setRecoveryMessage(
                "Recovery code updated. Store the new code safely.",
              );
            } catch (e) {
              setRecoveryMessage(
                e instanceof Error
                  ? e.message
                  : "Could not update recovery code.",
              );
            }
          }}
        >
          Update Recovery Code
        </button>
      </Card>

      <Card title="Invoice Settings">
        {f("prefix", "Invoice prefix")}
        {f("start", "Starting invoice number")}
        {f("annual", "Numbering", "", ["Continuous", "Financial year"])}
        {f("hsn", "Default HSN code")}
        {f("gst", "Default GST (%)", "decimal")}
        {f("cgst", "Default CGST (%)", "decimal")}
        {f("sgst", "Default SGST (%)", "decimal")}
        {f("igst", "Default IGST (%)", "decimal")}
        {f("unit", "Default quantity unit")}
        {f("jurisdiction", "Default jurisdiction")}
        {f("terms", "Terms and conditions", "area")}
        <button className="gold" onClick={save}>
          <Save /> Save Settings
        </button>
      </Card>

      <Card title="Backup">
        <button onClick={() => backup("invoices/export")}>
          <Download /> Complete Invoice History CSV
        </button>
        <button onClick={() => backup("backup")}>
          <FileJson /> Complete JSON Backup
        </button>
      </Card>
    </>
  );
}

export function Editor({
  d,
  s,
  set,
  next,
  preview,
  clear,
}: {
  d: Draft;
  s: Settings;
  set: (d: Draft) => void;
  next: string;
  preview: () => void;
  clear: () => void;
}) {
  const f = fields(d, set),
    c = calculate(d, s),
    mode = structure(d, s);

  return (
    <div className="editor">
      <div>
        <Card title="Bill Information">
          {f("kind", "Document type", "", [
            "GST Invoice",
            "Bill of Supply",
            "Estimate",
          ])}
          <Field
            label={
              d.kind === "Estimate"
                ? "Estimate number (assigned on save)"
                : "Bill number (assigned on issue)"
            }
            value={next}
          />
          {f("date", d.kind === "Estimate" ? "Estimate date" : "Bill date", "date")}
        </Card>

        <Card title="Customer Details">
          {f("name", "Customer name *")}
          {f("phone", "Phone number", "tel")}
          {f("address", "Customer address *", "area")}
          {f("state", "State *")}
          <Field label="State code" value={states[d.state] || ""} />
          {f("gstin", "Customer GSTIN")}
          {f("supply", "Place of supply *")}
        </Card>

        <Card title="Transport Details">
          {f("transport", "Transport")}
          {f("gr", "GR number")}
          {f("transportPhone", "Transport phone", "tel")}
        </Card>

        <section>
          <h2>Description of Goods</h2>
          {d.items.map((i, n) => {
            const a = fields(i, (v) =>
              set({
                ...d,
                items: d.items.map((item, k) => (k === n ? v : item)),
              }),
            );
            return (
              <div key={n} className="product">
                <b>{n + 1}.</b>
                {a("description", "Description of goods", "area")}
                {a("hsn", "HSN code")}
                {a("qty", "Qty", "decimal")}
                {a("unit", "Unit")}
                {a("rate", "Rate (₹)", "decimal")}
                <strong>{rs(c.items[n])}</strong>
                <button
                  className="icon"
                  title="Remove Product"
                  disabled={d.items.length === 1}
                  onClick={() =>
                    set({ ...d, items: d.items.filter((_, k) => k !== n) })
                  }
                >
                  <Trash2 />
                </button>
              </div>
            );
          })}
          <button
            onClick={() =>
              set({ ...d, items: [...d.items, ...fresh(s).items] })
            }
          >
            <Plus />
            Add Product
          </button>
        </section>

        <Card title="Charges & Tax">
          {f("making", "Making Charges Etc. (₹)", "decimal")}
          {d.kind !== "Bill of Supply" &&
            f(
              "mode",
              d.kind === "Estimate" ? "Estimated tax" : "GST structure",
              "",
              (
                d.kind === "Estimate"
                  ? "Auto|No GST|CGST + SGST|IGST"
                  : "Auto|CGST + SGST|IGST"
              ).split("|"),
            )}
          {d.kind !== "Bill of Supply" && mode === "CGST + SGST" && (
            <>
              {f("cgst", "CGST (%)", "decimal")}
              {f("sgst", "SGST (%)", "decimal")}
            </>
          )}
          {d.kind !== "Bill of Supply" &&
            mode === "IGST" &&
            f("igst", "IGST (%)", "decimal")}
          {f("round", "Round off (+/− ₹)", "decimal")}
        </Card>
      </div>

      <section className="summary">
        <h2>{d.kind === "Estimate" ? "Estimate Summary" : "Bill Summary"}</h2>
        {Object.entries({
          Subtotal: c.subtotal,
          "Making Charges": c.making,
          "Taxable Amount": c.taxable,
          ...(d.kind === "Bill of Supply" || d.mode === "No GST"
            ? {}
            : {
                ...(d.kind === "Estimate"
                  ? {
                      "Estimated CGST": c.cgst,
                      "Estimated SGST": c.sgst,
                      "Estimated IGST": c.igst,
                    }
                  : { CGST: c.cgst, SGST: c.sgst, IGST: c.igst }),
              }),
          "Round Off": c.round,
          "Grand Total": c.total,
        }).map(([name, value]) => (
          <div key={name} className="between">
            {name}
            <b>{rs(value)}</b>
          </div>
        ))}
        <p>{c.words}</p>
        <button onClick={preview}>
          <Eye />
          Preview {d.kind === "Estimate" ? "Estimate" : "Bill"}
        </button>
        <button className="link" onClick={clear}>
          Clear Form
        </button>
      </section>
    </div>
  );
}
