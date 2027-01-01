// Mapr Pro's price words, only from what the App Store answered (purchases
// loadProducts, 2026-12-31). Never a typed-in price: with no product there
// are no words, and the paywall says subscriptions aren't available.
// Pure, so the paywall and its tests read the same lines.

// "a month", "a year", "every 3 months", "a week".
export function perPeriod(period, fallbackUnit) {
  const unit = period?.unit || fallbackUnit;
  const value = Number(period?.value) || 1;
  if (!unit) return '';
  return value === 1 ? `a ${unit}` : `every ${value} ${unit}s`;
}

// "billed yearly", "billed monthly", or "billed every 3 months".
export function billedEvery(period, fallbackUnit) {
  const unit = period?.unit || fallbackUnit;
  const value = Number(period?.value) || 1;
  if (!unit) return '';
  if (value === 1) return `billed ${{ day: 'daily', week: 'weekly', month: 'monthly', year: 'yearly' }[unit]}`;
  return `billed every ${value} ${unit}s`;
}

// The free trial's length in days, for anything up to a week or so a day
// count is exact ("7"); null for months, years or no period.
export function trialDays(trialPeriod) {
  if (!trialPeriod?.unit) return null;
  const v = Number(trialPeriod.value) || 1;
  return { day: v, week: v * 7 }[trialPeriod.unit] ?? null;
}

// The free trial's length in words ("7 days", "1 month"): null when the
// store gave none.
export function trialLength(trialPeriod) {
  if (!trialPeriod?.unit) return null;
  const days = trialDays(trialPeriod);
  if (days) return `${days} ${days === 1 ? 'day' : 'days'}`;
  const v = Number(trialPeriod.value) || 1;
  return `${v} ${trialPeriod.unit}${v === 1 ? '' : 's'}`;
}

// "7 days free": null when the store gave no trial period.
export function trialWords(trialPeriod) {
  const len = trialLength(trialPeriod);
  return len ? `${len} free` : null;
}

// An amount in the store's own currency, in the phone's locale. null when
// the store didn't give the plain number and currency.
export function money(amount, currencyCode, locale) {
  if (!Number.isFinite(amount) || !currencyCode) return null;
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency: currencyCode }).format(amount);
  } catch {
    return null;
  }
}

const monthsIn = (period, fallbackUnit) => {
  const unit = period?.unit || fallbackUnit;
  const value = Number(period?.value) || 1;
  return { month: value, year: value * 12 }[unit] || null;
};

// The yearly plan's secondary line: about how much a month, and how much
// less than paying monthly for a year, both worked out from the store's own
// prices (same currency only). null when the store didn't give them.
export function annualEquivalent(annual, monthly, locale) {
  const months = monthsIn(annual?.period, 'year');
  if (!annual || !months || !Number.isFinite(annual.price)) return null;
  const perMonth = money(annual.price / months, annual.currencyCode, locale);
  if (!perMonth) return null;
  let saving = null;
  if (monthly && Number.isFinite(monthly.price) && monthly.currencyCode === annual.currencyCode && monthsIn(monthly.period, 'month') === 1) {
    const pct = Math.floor((1 - annual.price / (monthly.price * months)) * 100);
    if (pct > 0) saving = pct;
  }
  return saving ? `About ${perMonth} a month, ${saving}% less than monthly` : `About ${perMonth} a month`;
}
