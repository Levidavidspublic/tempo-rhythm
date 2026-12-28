import Link from "next/link";

// The return URL is public. A checkout reference alone cannot prove payment.
export default function SuccessPage() {
  return (
    <main className="tp-auth" id="main" dir="ltr" lang="en">
      <div className="tp-auth-card">
        <h1 className="tp-auth-card__title">Payment unverified</h1>
        <p className="tp-auth-card__lede">
          We can’t confirm a payment here. If you finished checkout, check for a receipt
          before trying again.
        </p>
        <Link className="tp-btn tp-btn--primary tp-btn--block" href="/">
          Back to Tempo
        </Link>
        <Link className="tp-auth-card__foot underline" href="/contact">
          Get help with a payment
        </Link>
      </div>
    </main>
  );
}
