
import crypto from "node:crypto";
import {
  PAYMENT_STATUS,
  cashfreeRequest,
  json,
  supabaseAdmin,
} from "../_lib/cashfree.js";
import {
  EMAIL_PATTERN,
  MOBILE_PATTERN,
  calculateAge,
  getCategoryPrices,
  getEligibleCategories,
  parseCategories,
} from "../../src/lib/tournamentRules.js";

const clean = (value, max = 200) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

export async function POST(request) {
  let body;

  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid request." }, 400);
  }

  const form = {
    studentName: clean(body.studentName),
    dob: clean(body.dob, 10),
    gender: clean(body.gender, 20),
    category: clean(body.category, 60),
    kscaId: clean(body.kscaId, 60),
    fideId: clean(body.fideId, 60),
    academy: clean(body.academy),
    parentName: clean(body.parentName),
    mobile: clean(body.mobile, 10),
    email: clean(body.email),
    notes: clean(body.notes, 1000),
  };

  const tournamentId = clean(body.tournamentId, 100);

  // Required field validation
  if (
    !tournamentId ||
    !form.studentName ||
    !form.gender ||
    !form.fideId
  ) {
    return json(
      { error: "Please fill in all required fields, including FIDE ID. Enter NA if unavailable." },
      400
    );
  }

  if (!MOBILE_PATTERN.test(form.mobile)) {
    return json({ error: "Please enter a valid 10-digit mobile number." }, 400);
  }

  if (form.email && !EMAIL_PATTERN.test(form.email)) {
    return json({ error: "Please enter a valid email address." }, 400);
  }

  const supabase = supabaseAdmin();

  // Load tournament details from database
  const { data: tournament, error: tournamentError } = await supabase
    .from("opportunities")
    .select("id, type, status, title, date, venue, category, category_prices")
    .eq("id", tournamentId)
    .maybeSingle();

  if (tournamentError) {
    console.error("Tournament lookup failed", tournamentError);
    return json({ error: "Unable to load tournament. Please try again." }, 500);
  }

  if (
    !tournament ||
    tournament.type !== "tournaments" ||
    tournament.status !== "Published"
  ) {
    return json(
      { error: "This tournament is not open for registration." },
      404
    );
  }

  const refDate = "2026-12-31";
  const age = calculateAge(form.dob, refDate);

  if (age === null) {
    return json({ error: "Please enter a valid date of birth." }, 400);
  }

  const eligible = getEligibleCategories(
    parseCategories(tournament.category),
    age
  );

  if (!eligible.includes(form.category)) {
    return json(
      { error: "Please select an eligible tournament category." },
      400
    );
  }

  const fee = Number(getCategoryPrices(tournament)[form.category]);

  if (!Number.isFinite(fee) || fee < 0) {
    return json(
      {
        error:
          "The entry fee for this category is not configured. Please contact the organiser.",
      },
      400
    );
  }

  const orderId = `UPZ_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
  const isFree = fee === 0;

  // Save registration
  const { data: registration, error: insertError } = await supabase
    .from("tournament_registrations")
    .insert([
      {
        tournament_id: tournament.id,
        tournament_name: tournament.title,
        tournament_date: tournament.date || null,
        tournament_venue: tournament.venue || null,
        tournament_fee: fee,

        student_name: form.studentName,
        date_of_birth: form.dob,
        gender: form.gender,
        category: form.category,

        ksca_id: form.kscaId || null,
        fide_id: form.fideId,
        academy: form.academy || null,
        parent_name: form.parentName,
        mobile_number: form.mobile,
        email: form.email || null,
        notes: form.notes || null,

        payment_status: isFree
          ? PAYMENT_STATUS.VERIFIED
          : PAYMENT_STATUS.PENDING,
        payment_method: isFree ? "Free entry" : null,
        cashfree_order_id: orderId,
      },
    ])
    .select("id")
    .single();

  if (insertError) {
    console.error("Registration insert failed", insertError);
    return json(
      { error: "Unable to save registration. Please try again." },
      500
    );
  }

  if (isFree) {
    return json({ orderId, free: true });
  }

  const siteUrl = process.env.SITE_URL || new URL(request.url).origin;

  try {
    const order = await cashfreeRequest("/orders", {
      method: "POST",
      body: {
        order_id: orderId,
        order_amount: fee,
        order_currency: "INR",
        customer_details: {
          customer_id: `cust_${form.mobile}`,
          customer_name: form.parentName || form.studentName,
          customer_phone: form.mobile,
          ...(form.email ? { customer_email: form.email } : {}),
        },
        order_meta: {
          return_url: `${siteUrl}/tournaments/payment-status?order_id={order_id}`,
          notify_url: `${siteUrl}/api/cashfree/webhook`,
        },
        order_note: `${tournament.title} - ${form.category}`.slice(0, 200),
        order_tags: {
          registration_id: String(registration.id),
          tournament_id: String(tournament.id),
        },
      },
    });

    return json({
      orderId,
      paymentSessionId: order.payment_session_id,
    });
  } catch (error) {
    console.error("Cashfree order creation failed", error.details || error);

    await supabase
      .from("tournament_registrations")
      .delete()
      .eq("id", registration.id);

    return json(
      { error: "Unable to start payment. Please try again." },
      502
    );
  }
}
