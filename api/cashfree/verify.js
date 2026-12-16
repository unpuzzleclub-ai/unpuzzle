import { json, syncOrder } from "../_lib/cashfree.js";

// Called by the payment-status page after Cashfree redirects back.
export async function GET(request) {
  const orderId = new URL(request.url).searchParams.get("order_id") || "";

  if (!/^[A-Za-z0-9_-]{1,45}$/.test(orderId)) {
    return json({ error: "Invalid order." }, 400);
  }

  try {
    const registration = await syncOrder(orderId);

    if (!registration) {
      return json({ error: "Registration not found." }, 404);
    }

    return json({
      orderId,
      paymentStatus: registration.payment_status,
      tournamentId: registration.tournament_id,
      tournamentName: registration.tournament_name,
      tournamentDate: registration.tournament_date,
      tournamentVenue: registration.tournament_venue,
      studentName: registration.student_name,
      category: registration.category,
      fee: registration.tournament_fee,
    });
  } catch (error) {
    console.error("Payment verification failed", error.details || error);
    return json({ error: "Unable to check payment status. Please refresh." }, 502);
  }
}
