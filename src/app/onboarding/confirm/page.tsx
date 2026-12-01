// Landing page for magic links. It only renders a button that POSTs to /auth/confirm, so
// mail-scanner / link-preview GET requests can't consume the one-time token.
export default async function ConfirmPage({
  searchParams,
}: {
  searchParams: Promise<{ token_hash?: string; type?: string }>;
}) {
  const { token_hash, type } = await searchParams;
  const valid = !!token_hash && (type === "invite" || type === "magiclink");

  return (
    <main className="narrow">
      <div className="card stack">
        <h1>One last step</h1>
        {valid ? (
          <form method="post" action="/auth/confirm" className="stack">
            <input type="hidden" name="token_hash" value={token_hash} />
            <input type="hidden" name="type" value={type} />
            <p className="muted">Confirm to continue to your BalkanExpatHub account.</p>
            <button type="submit">Continue</button>
          </form>
        ) : (
          <>
            <div className="msg err">This link is not valid.</div>
            <a href="/login">Request a new sign-in link</a>
          </>
        )}
      </div>
    </main>
  );
}
