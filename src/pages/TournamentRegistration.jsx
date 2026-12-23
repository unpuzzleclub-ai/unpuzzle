
import { useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  CalendarDays,
  MapPin,
  ShieldCheck,
  Tag,
} from "lucide-react";
import { load } from "@cashfreepayments/cashfree-js";

import {
  EMAIL_PATTERN,
  MOBILE_PATTERN,
  calculateAge,
  getCategoryPrices,
  getDefaultCategory,
  getEligibleCategories,
  parseCategories,
} from "../lib/tournamentRules";

import "../styles/TournamentRegistration.css";

const PROMO_CODES = ["VCA100", "SCHOOL100", "ACADEMY100"];
const PROMO_DISCOUNT = 100;

function TournamentRegistration() {
  const { itemId } = useParams();
  const { state } = useLocation();
  const navigate = useNavigate();

  const tournament = state?.tournament;
  const categories = parseCategories(tournament?.category);

  const eventDate = tournament?.date || "";
  const refDate = "2026-12-31";
  const categoryPrices = getCategoryPrices(tournament);

  const [form, setForm] = useState({
    studentName: "",
    dob: "",
    gender: "",
    category: "",
    kscaId: "",
    fideId: "",
    academy: "",
    parentName: "",
    mobile: "",
    email: "",
    notes: "",
  });

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  const [promoCode, setPromoCode] = useState("");
  const [appliedPromoCode, setAppliedPromoCode] = useState("");
  const [promoMessage, setPromoMessage] = useState("");
  const [promoError, setPromoError] = useState(false);

  const age = calculateAge(form.dob, refDate);
  const eligibleCategories = getEligibleCategories(categories, age);

  const selectedFee =
    form.category && categoryPrices[form.category] !== undefined
      ? Number(categoryPrices[form.category])
      : null;

  const isOpenCategory =
    form.category?.trim().toLowerCase() === "open";

  const discount =
    PROMO_CODES.includes(appliedPromoCode) &&
    !isOpenCategory &&
    Number.isFinite(selectedFee)
      ? Math.min(PROMO_DISCOUNT, selectedFee)
      : 0;

  const finalFee = Number.isFinite(selectedFee)
    ? Math.max(0, selectedFee - discount)
    : null;

  const updateField = (event) => {
    const { name, value } = event.target;

    if (name === "mobile") {
      const digitsOnly = value.replace(/\D/g, "").slice(0, 10);

      setForm((previous) => ({
        ...previous,
        mobile: digitsOnly,
      }));
      return;
    }

    if (name === "dob") {
      const calculatedAge = calculateAge(value, refDate);
      const defaultCategory = getDefaultCategory(
        categories,
        calculatedAge
      );

      setForm((previous) => ({
        ...previous,
        dob: value,
        category: defaultCategory,
      }));

      return;
    }

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  const applyPromoCode = () => {
    const enteredCode = promoCode.trim().toUpperCase();

    setPromoMessage("");
    setPromoError(false);

    if (!enteredCode) {
      setAppliedPromoCode("");
      setPromoError(true);
      setPromoMessage("Please enter a promo code.");
      return;
    }

    if (!PROMO_CODES.includes(enteredCode)) {
      setAppliedPromoCode("");
      setPromoError(true);
      setPromoMessage("Invalid promo code. Please check and try again.");
      return;
    }

    setAppliedPromoCode(enteredCode);

    if (isOpenCategory) {
      setPromoMessage(
        `${enteredCode} applied, but Open category registrations are not eligible for a discount.`
      );
    } else {
      setPromoMessage(
        `${enteredCode} applied successfully! ₹100 discount added.`
      );
    }
  };

  const removePromoCode = () => {
    setAppliedPromoCode("");
    setPromoCode("");
    setPromoMessage("");
    setPromoError(false);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (!tournament) {
      setMessage(
        "Tournament details are missing. Please return to the tournament list."
      );
      return;
    }

    if (!form.studentName.trim()) {
      setMessage("Please enter the student's name.");
      return;
    }

    if (!form.fideId.trim()) {
      setMessage("Please enter FIDE ID or NA if unavailable.");
      return;
    }

    if (!form.dob || age === null) {
      setMessage("Please enter a valid date of birth.");
      return;
    }

    if (!eligibleCategories.includes(form.category)) {
      setMessage("Please select an eligible tournament category.");
      return;
    }

    if (!Number.isFinite(selectedFee) || selectedFee < 0) {
      setMessage(
        "The entry fee for this category is not configured. Please contact the organiser."
      );
      return;
    }

    if (!MOBILE_PATTERN.test(form.mobile)) {
      setMessage("Please enter a valid 10-digit mobile number.");
      return;
    }

    if (!form.kscaId.trim()) {
      setMessage("Please enter your KSCA ID or State Name.");
      return;
    }

    if (
      form.email.trim() &&
      !EMAIL_PATTERN.test(form.email.trim())
    ) {
      setMessage(
        "Please enter a valid email address containing @ and a valid domain."
      );
      return;
    }

    setLoading(true);
    setMessage("");

    try {
      const response = await fetch("/api/cashfree/create-order", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...form,
          fideId: form.fideId.trim() || "NA",
          tournamentId: itemId,
          promoCode: appliedPromoCode,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || "Unable to start payment.");
      }

      if (data.free) {
        navigate(
          `/tournaments/payment-status?order_id=${encodeURIComponent(
            data.orderId
          )}`
        );
        return;
      }

      const cashfree = await load({
        mode:
          import.meta.env.VITE_CASHFREE_ENV === "production"
            ? "production"
            : "sandbox",
      });

      const result = await cashfree.checkout({
        paymentSessionId: data.paymentSessionId,
        redirectTarget: "_self",
      });

      if (result?.error) {
        throw new Error(
          result.error.message || "Payment could not be started."
        );
      }
    } catch (error) {
      console.error("Tournament registration error:", error);

      setMessage(
        error.message ||
          "Unable to submit registration. Please try again."
      );

      setLoading(false);
    }
  };

  if (!tournament) {
    return (
      <main className="tr-page">
        <div className="tr-container tr-not-found">
          <h2>Tournament details not found</h2>

          <p>
            Please return to the tournaments page and click Register on your
            selected tournament.
          </p>

          <Link to="/tournaments" className="tr-primary-button">
            <ArrowLeft size={17} />
            Back to Tournaments
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="tr-page">
      <div className="tr-container">
        <header className="tr-topbar">
          <Link to="/tournaments" className="tr-back-link">
            <ArrowLeft size={17} />
            Back to Tournaments
          </Link>

          <Link to="/" className="tr-brand">
            Unpuzzle Club
          </Link>
        </header>

        <section className="tr-heading">
          <span>UNPUZZLE CLUB • CHESS</span>
          <h1>Tournament Registration</h1>
          <p>Complete the form below to register for the tournament.</p>
        </section>

        <section className="tr-event-card">
          <div>
            <span className="tr-event-label">TOURNAMENT</span>

            <h2>{tournament.title}</h2>

            {tournament.date && (
              <p>
                <CalendarDays size={16} />
                {new Date(
                  `${tournament.date}T00:00:00`
                ).toLocaleDateString("en-IN", {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}
              </p>
            )}

            {tournament.venue && (
              <p>
                <MapPin size={16} />
                {tournament.venue}
              </p>
            )}
          </div>
        </section>

        <form className="tr-form" onSubmit={handleSubmit}>
          {/* 01. Student Details */}
          <section className="tr-form-section">
            <h2>01. Student Details</h2>

            <div className="tr-grid">
              <label>
                Student Name *
                <input
                  name="studentName"
                  value={form.studentName}
                  onChange={updateField}
                  placeholder="Enter student's full name"
                  required
                />
              </label>

              <label>
                Date of Birth *
                <input
                  type="date"
                  name="dob"
                  value={form.dob}
                  onChange={updateField}
                  max={eventDate || undefined}
                  required
                />
              </label>

              <label>
                Gender *
                <select
                  name="gender"
                  value={form.gender}
                  onChange={updateField}
                  required
                >
                  <option value="">Select gender</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </label>

              <label>
                Academy / School
                <input
                  name="academy"
                  value={form.academy}
                  onChange={updateField}
                  placeholder="Enter academy or school"
                />
              </label>


              <label>
              KSCA ID *
              <input
                name="kscaId"
                value={form.kscaId}
                onChange={updateField}
                placeholder="Enter KSCA ID or State Name"
                required
              />
              <i className="tr-field-hint">
                KSCA ID is mandatory for Karnataka players.
                Players from other states should enter their State Name.
                {" "}
                <a
                  href="https://karnatakachess.com/player-registration/"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Click here to register for KSCA ID.
                </a>
              </i>
            </label>
              {/* <label>
                KSCA ID
                <input
                  name="kscaId"
                  value={form.kscaId}
                  onChange={updateField}
                  placeholder="Enter KSCA ID"
                />
              </label> */}

              <label>
                FIDE ID *
                <input
                  name="fideId"
                  value={form.fideId}
                  onChange={updateField}
                  placeholder="Enter FIDE ID or NA"
                  required
                />
                <small className="tr-field-hint">
                  If you don't have a FIDE ID, enter NA.
                </small>
              </label>
            </div>
          </section>

          {/* 02. Tournament Category */}
          <section className="tr-form-section">
            <h2>02. Tournament Category</h2>

            {form.dob && (
              <div className="tr-age-info">
                <p>
                  <strong>Under 8:</strong> Born on or after 01 January 2019
                </p>

                <p>
                  <strong>Under 10:</strong> Born on or after 01 January 2017
                </p>

                <p>
                  <strong>Under 12:</strong> Born on or after 01 January 2015
                </p>

                <p>
                  <strong>Under 15:</strong> Born on or after 01 January 2012
                </p>

                <p>
                  <strong>Open:</strong> No age restriction
                </p>

                <b>
                  Your age category is selected automatically. You may choose
                  a higher eligible category.
                </b>
              </div>
            )}

            <label>
              Select Category *
              <select
                name="category"
                value={form.category}
                onChange={updateField}
                required
                disabled={!form.dob || eligibleCategories.length === 0}
              >
                <option value="">Choose category</option>

                {eligibleCategories.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            </label>

            {form.category && (
              <div className="tr-selected-fee">
                <span>Entry Fee — {form.category}</span>

                <strong>
                  {Number.isFinite(selectedFee)
                    ? `₹${selectedFee}`
                    : "Fee not configured"}
                </strong>
              </div>
            )}

            {/* Promo Code */}
            <div className="tr-promo-section">
              <label htmlFor="promoCode">
                <Tag size={16} />
                Have a Promo Code?
              </label>

              <div className="tr-promo-input-row">
                <input
                  id="promoCode"
                  type="text"
                  value={promoCode}
                  onChange={(event) => {
                    setPromoCode(event.target.value.toUpperCase());
                    setAppliedPromoCode("");
                    setPromoMessage("");
                    setPromoError(false);
                  }}
                  placeholder="Enter promo code"
                  disabled={Boolean(appliedPromoCode)}
                />

                {appliedPromoCode ? (
                  <button
                    type="button"
                    className="tr-promo-button tr-promo-remove"
                    onClick={removePromoCode}
                  >
                    Remove
                  </button>
                ) : (
                  <button
                    type="button"
                    className="tr-promo-button"
                    onClick={applyPromoCode}
                  >
                    Apply
                  </button>
                )}
              </div>

              {promoMessage && (
                <p
                  className={`tr-promo-message ${
                    promoError
                      ? "tr-promo-error"
                      : "tr-promo-success"
                  }`}
                  role="status"
                >
                  {promoMessage}
                </p>
              )}

              {/* <small className="tr-promo-hint">
                VCA100, SCHOOL100 and ACADEMY100 offer ₹100 off eligible age
                categories. Open category is excluded.
              </small> */}
            </div>
          </section>

          {/* 03. Parent / Guardian Details */}
          <section className="tr-form-section">
            <h2>03. Parent / Guardian Details</h2>

            <div className="tr-grid">
              <label>
                Parent / Guardian Name
                <input
                  name="parentName"
                  value={form.parentName}
                  onChange={updateField}
                  placeholder="Enter parent or guardian name"
                />
              </label>

              <label>
                WhatsApp Number *
                <input
                  type="tel"
                  name="mobile"
                  inputMode="numeric"
                  value={form.mobile}
                  onChange={updateField}
                  placeholder="10-digit mobile number"
                  pattern="[6-9][0-9]{9}"
                  maxLength={10}
                  required
                />
              </label>

              <label className="tr-full">
                Email Address
                <input
                  type="email"
                  name="email"
                  value={form.email}
                  onChange={updateField}
                  placeholder="example@email.com"
                />
              </label>

              <label className="tr-full">
                Additional Information
                <textarea
                  name="notes"
                  rows="3"
                  value={form.notes}
                  onChange={updateField}
                  placeholder="Any additional information"
                />
              </label>
            </div>
          </section>

          {/* 04. Payment Details */}
          <section className="tr-form-section">
            <h2>04. Payment Details</h2>

            <p className="tr-payment-text">
              Pay securely online with UPI, cards, net banking or wallets via
              Cashfree. Your registration is confirmed as soon as payment
              succeeds.
            </p>

            {Number.isFinite(selectedFee) && (
              <div className="tr-payment-summary">
                <div className="tr-payment-summary-row">
                  <span>Entry Fee</span>
                  <strong>₹{selectedFee}</strong>
                </div>

                {discount > 0 && (
                  <div className="tr-payment-summary-row tr-discount-row">
                    <span>Promo Discount ({appliedPromoCode})</span>
                    <strong>- ₹{discount}</strong>
                  </div>
                )}

                <div className="tr-payment-total">
                  <span>Amount to Pay</span>
                  <strong>₹{finalFee}</strong>
                </div>
              </div>
            )}
          </section>

          {message && (
            <div className="tr-error-message" role="alert">
              {message}
            </div>
          )}

          <button
            type="submit"
            className="tr-submit-button"
            disabled={loading}
          >
            {loading
              ? "Redirecting to payment..."
              : finalFee === 0
                ? "Complete Registration"
                : Number.isFinite(finalFee)
                  ? `Pay ₹${finalFee} & Register`
                  : "Proceed to Payment"}
          </button>

          <p className="tr-footer-note">
            <ShieldCheck size={14} />
            Payments are processed securely by Cashfree Payments.
          </p>
        </form>
      </div>
    </main>
  );
}

export default TournamentRegistration;
