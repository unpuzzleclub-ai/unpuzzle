// Shared between the browser (TournamentRegistration page) and the
// serverless payment API, so fees and eligibility are checked the same way
// on both sides. Keep this file free of browser-only or Node-only imports.

export const DEFAULT_CATEGORIES = [
  "Under 8",
  "Under 10",
  "Under 12",
  "Under 15",
  "Open",
];

export function parseCategories(category) {
  if (Array.isArray(category)) return category;

  if (typeof category === "string" && category.trim()) {
    return category
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
  }

  return DEFAULT_CATEGORIES;
}

// export function calculateAge(dob, eventDate) {
//   if (!dob || !eventDate) return null;

//   const birth = new Date(`${dob}T00:00:00`);
//   const event = new Date(`${eventDate}T00:00:00`);

//   if (Number.isNaN(birth.getTime()) || Number.isNaN(event.getTime())) {
//     return null;
//   }

//   if (birth > event) return null;

//   let age = event.getFullYear() - birth.getFullYear();

//   const birthdayNotReached =
//     event.getMonth() < birth.getMonth() ||
//     (event.getMonth() === birth.getMonth() &&
//       event.getDate() < birth.getDate());

//   if (birthdayNotReached) age--;

//   return age;
// }

export function calculateAge(dob, refDate) {
  if (!dob || !refDate) return null;

  const birth = new Date(`${dob}T00:00:00`);
  const reference = new Date(`${refDate}T00:00:00`);

  if (
    Number.isNaN(birth.getTime()) ||
    Number.isNaN(reference.getTime()) ||
    birth > reference
  ) {
    return null;
  }

  let age = reference.getFullYear() - birth.getFullYear();

  const birthdayNotReached =
    reference.getMonth() < birth.getMonth() ||
    (reference.getMonth() === birth.getMonth() &&
      reference.getDate() < birth.getDate());

  if (birthdayNotReached) age--;

  return age;
}


export function getCategoryLimit(category) {
  const match = category.match(/(?:under|u)[\s-]*(\d+)/i);
  return match ? Number(match[1]) : null;
}

export function getEligibleCategories(categories, age) {
  if (age === null) return [];

  return categories.filter((category) => {
    if (category.toLowerCase() === "open") return true;

    const limit = getCategoryLimit(category);
    return limit !== null && age < limit;
    //return limit !== null && age < limit;
  });
}

export function getDefaultCategory(categories, age) {
  const eligible = getEligibleCategories(categories, age);

  const ageCategories = eligible
    .filter((category) => category.toLowerCase() !== "open")
    .sort((a, b) => getCategoryLimit(a) - getCategoryLimit(b));

  return (
    ageCategories[0] ||
    eligible.find((category) => category.toLowerCase() === "open") ||
    ""
  );
}

export function getCategoryPrices(tournament) {
  let prices = tournament?.category_prices || {};

  if (typeof prices === "string") {
    try {
      prices = JSON.parse(prices);
    } catch {
      prices = {};
    }
  }

  return prices && typeof prices === "object" ? prices : {};
}

export const MOBILE_PATTERN = /^[6-9]\d{9}$/;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
