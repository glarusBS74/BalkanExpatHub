import LoginForm from "@/components/LoginForm";

const ERRORS: Record<string, string> = {
  expired: "That link has expired or was already used. Request a new one below.",
  invalid: "That link is not valid. Request a new one below.",
  suspended: "This account is suspended. Please contact support.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="narrow">
      <div className="stack">
        <h1>Sign in</h1>
        {error && ERRORS[error] && <div className="msg err">{ERRORS[error]}</div>}
        <div className="card">
          <LoginForm />
        </div>
        <p className="muted">
          No account yet? <a href="/">Claim a Beta seat</a>
        </p>
      </div>
    </main>
  );
}
