import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2, Clock, Loader2, XCircle } from "lucide-react";

import "../styles/TournamentRegistration.css";

const WHATSAPP_GROUP_URL =
  "https://chat.whatsapp.com/CEVgF7nbJqM2VMXJF9fxmx?s=sw&p=i&iam=2";

const MAX_POLLS = 6;
const POLL_INTERVAL_MS = 3000;

function TournamentPaymentStatus() {
  const [searchParams] = useSearchParams();
  const orderId = searchParams.get("order_id");

  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!orderId) return undefined;

    let cancelled = false;
    let timer;
    let attempts = 0;

    const check = async () => {
      attempts += 1;

      try {
        const response = await fetch(
          `/api/cashfree/verify?order_id=${encodeURIComponent(orderId)}`
        );
        const data = await response.json().catch(() => ({}));

        if (cancelled) return;

        if (!response.ok) {
          throw new Error(data.error || "Unable to check payment status.");
        }

        setResult(data);
        setError("");

        // Cashfree can take a few seconds to settle a UPI payment.
        if (data.paymentStatus === "Payment Pending" && attempts < MAX_POLLS) {
          timer = setTimeout(check, POLL_INTERVAL_MS);
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
      }
    };

    check();

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [orderId]);

  if (!orderId) {
    return (
      <StatusCard icon={<XCircle size={60} />} title="Order not found">
        <p>We couldn&apos;t find a payment reference in this link.</p>
        <BackButton />
      </StatusCard>
    );
  }

  if (error && !result) {
    return (
      <StatusCard icon={<XCircle size={60} />} title="Couldn't check payment">
        <p>{error}</p>
        <p>
          If money was deducted, your registration will be updated
          automatically. Order reference: <strong>{orderId}</strong>
        </p>
        <BackButton />
      </StatusCard>
    );
  }

  if (!result) {
    return (
      <StatusCard
        icon={<Loader2 size={60} className="tr-spin" />}
        title="Confirming your payment..."
      >
        <p>Please don&apos;t close this page.</p>
      </StatusCard>
    );
  }

  const details = (
    <>
      <p>
        <strong>Tournament:</strong> {result.tournamentName}
      </p>
      <p>
        <strong>Player:</strong> {result.studentName}
      </p>
      <p>
        <strong>Category:</strong> {result.category}
      </p>
      <p>
        <strong>Entry Fee:</strong> ₹{result.fee}
      </p>
      <p>
        <strong>Order ID:</strong> {result.orderId}
      </p>
    </>
  );

  if (result.paymentStatus === "Verified") {
    return (
      <StatusCard icon={<CheckCircle2 size={60} />} title="Registration Confirmed!">
        {details}
        <p className="tr-paid">Payment Status: Paid</p>

        <div className="tr-success-actions">
          <a
            href={WHATSAPP_GROUP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="tr-primary-button tr-whatsapp-button"
          >
            Join WhatsApp Group
          </a>
          <BackButton />
        </div>
      </StatusCard>
    );
  }

  if (result.paymentStatus === "Payment Failed") {
    return (
      <StatusCard
        icon={<XCircle size={60} />}
        title="Payment Failed"
        variant="failed"
      >
        {details}
        <p>
          Your payment didn&apos;t go through, so the registration is not
          confirmed. If money was deducted, it will be refunded by your bank.
        </p>
        <BackButton label="Try Again" />
      </StatusCard>
    );
  }

  return (
    <StatusCard icon={<Clock size={60} />} title="Payment Processing" variant="pending">
      {details}
      <p className="tr-pending">Payment Status: Awaiting confirmation</p>
      <p>
        We haven&apos;t received confirmation from your bank yet. Your
        registration will be confirmed automatically once it arrives; you can
        refresh this page to check again.
      </p>
      <BackButton />
    </StatusCard>
  );
}

function StatusCard({ icon, title, variant = "", children }) {
  return (
    <main className="tr-page">
      <div className={`tr-success-card ${variant ? `tr-status-${variant}` : ""}`}>
        {icon}
        <h1>{title}</h1>
        {children}
      </div>
    </main>
  );
}

function BackButton({ label = "Back to Tournaments" }) {
  return (
    <Link
      to="/tournaments"
      className="tr-primary-button tr-back-tournaments-button"
    >
      {label}
    </Link>
  );
}

export default TournamentPaymentStatus;
