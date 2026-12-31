import { useEffect, useState, type FormEvent } from "react";
import { Eye, EyeOff, KeyRound, LockKeyhole } from "lucide-react";
import { api } from "./ui";

export function AuthPanel({
  configured,
  error,
  onAuth,
}: {
  configured: boolean;
  error: string;
  onAuth: () => Promise<void>;
}) {
  const [mode, setMode] = useState(configured ? "login" : "setup");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState(error);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setMode(configured ? "login" : "setup");
    setMessage(error);
  }, [configured, error]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage("");

    try {
      if (mode === "setup") {
        await api("auth/setup", { username, password, recoveryCode });
        await onAuth();
      } else if (mode === "recover") {
        await api("auth/recover", { username, recoveryCode, newPassword });
        setMode("login");
        setPassword("");
        setRecoveryCode("");
        setMessage("Password changed. Sign in with the new password.");
      } else {
        await api("auth/login", { username, password });
        await onAuth();
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Please retry.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-card">
        <div className="auth-mark">
          <KeyRound />
        </div>
        <p className="eyebrow">SONI JEWELS</p>
        <h1>
          {mode === "setup"
            ? "Set up your login"
            : mode === "recover"
              ? "Reset password"
              : "Welcome back"}
        </h1>
        <p className="muted">
          {mode === "setup"
            ? "Create the shopkeeper login and save a recovery code somewhere safe."
            : mode === "recover"
              ? "Enter your recovery code to choose a new password."
              : "Sign in to manage bills and customer history."}
        </p>

        <form onSubmit={submit} className="auth-form">
          {mode !== "setup" && (
            <label>
              Username
              <input
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </label>
          )}

          {mode === "setup" && (
            <>
              <label>
                Username
                <input
                  required
                  minLength={3}
                  maxLength={60}
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </label>
              <label>
                Password
                <input
                  required
                  minLength={8}
                  maxLength={128}
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              <label>
                Recovery code
                <input
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete="off"
                  value={recoveryCode}
                  onChange={(e) => setRecoveryCode(e.target.value)}
                />
              </label>
              <small>
                Password and recovery code: use at least 8 characters. Keep the
                recovery code somewhere safe.
              </small>
            </>
          )}

          {mode === "login" && (
            <label>
              Password
              <input
                required
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
          )}

          {mode === "recover" && (
            <>
              <label>
                Recovery code
                <input
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete="off"
                  value={recoveryCode}
                  onChange={(e) => setRecoveryCode(e.target.value)}
                />
              </label>
              <label>
                New password
                <input
                  required
                  minLength={8}
                  maxLength={128}
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </label>
            </>
          )}

          <button
            className="link auth-link"
            type="button"
            aria-pressed={showPassword}
            onClick={() => setShowPassword((value) => !value)}
          >
            {showPassword ? <EyeOff /> : <Eye />}
            {showPassword ? "Hide password" : "Show password"}
          </button>

          {(message || error) && (
            <p className="auth-message" role="alert">
              {message || error}
            </p>
          )}

          <button className="gold" disabled={busy} type="submit">
            <LockKeyhole />
            {busy
              ? "Please wait…"
              : mode === "setup"
                ? "Create secure login"
                : mode === "recover"
                  ? "Change password"
                  : "Sign in"}
          </button>
        </form>

        {configured && mode === "login" && (
          <button
            className="link auth-link"
            onClick={() => {
              setMode("recover");
              setMessage("");
            }}
          >
            Forgot password? Use recovery code
          </button>
        )}

        {configured && mode === "recover" && (
          <button
            className="link auth-link"
            onClick={() => {
              setMode("login");
              setMessage("");
            }}
          >
            Back to sign in
          </button>
        )}
      </section>
    </main>
  );
}
