import BetaSignupForm from "@/components/BetaSignupForm";

export default function Landing() {
  return (
    <main className="narrow">
      <div className="stack">
        <div>
          <h1>BalkanExpatHub</h1>
          <p className="muted">
            Tax and compliance for expats freelancing (art. 29) or running a non-VAT EOOD in Bulgaria — with automatic
            VAT-threshold alerts.
          </p>
        </div>
        <div className="card">
          <h2>Join the free Beta — 30 seats</h2>
          <p className="muted">Enter your email and we'll send your personal onboarding link.</p>
          <BetaSignupForm />
        </div>
        <p className="muted">
          Already a member? <a href="/login">Sign in</a>
        </p>
      </div>
    </main>
  );
}
