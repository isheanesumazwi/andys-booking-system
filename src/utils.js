export const JOB_STATUSES = ['Pending Confirmation', 'Booked', 'In Progress', 'Rescheduled', 'Completed', 'Cancelled', 'No-show'];
// Finished one way or another, so these never block a slot, a vehicle or the day's line-up.
export const CLOSED_STATUSES = ['Completed', 'Cancelled', 'No-show'];
export const PAYMENT_STATUSES = ['Unpaid', 'Paid', 'Pay Later'];
export const WORKSHOP = { name: "Beechwood Car Care", address: '1A Warwick Rd, Newport NP19 8JJ, United Kingdom', phone: '+44 7915 392353', email: 'andybeechwoodcarcare@gmail.com' };
// Name and one-line summary. The names must stay as they are: the database confirms these three straight away.
export const SERVICE_PACKAGES = [
  ['Interim service', 'Engine oil and oil filter change, with our free battery and safety checks.'],
  ['Full service', 'Our 50-point service checklist, with new oil, oil filter and air filter.'],
  ['Major service', 'Everything in a full service, plus brake fluid and coolant replaced and a new pollen filter.'],
];
// What each package covers, taken from the workshop's 50-point service checklist.
export const SERVICE_CHECKS = {
  'Interim service': ['New engine oil and oil filter', 'Fluid levels topped up', 'Free battery check', 'Free suspension and safety check'],
  'Full service': ['New engine oil, oil filter and air filter', 'Brake fluid and coolant topped up', 'Brakes, steering, suspension and exhaust inspected', 'Lights, wipers, tyres and battery checked', 'Road test and service book stamped'],
  'Major service': ['Everything in a full service', 'Brake fluid replaced', 'Coolant flushed and replaced', 'New pollen filter'],
};
export const isAutoConfirmed = (service) => SERVICE_PACKAGES.some(([name]) => name.toLowerCase() === service.trim().toLowerCase());
export const slotLabel = (slot) => { const hour = Number(slot.slice(0, 2)); return `${hour > 12 ? hour - 12 : hour}:${slot.slice(3, 5)}${hour >= 12 ? 'pm' : 'am'}`; };
// Used until the owner's saved opening hours load, and if they can't be loaded.
export const DEFAULT_SETTINGS = { open_days: [3, 4], open_time: '10:30', close_time: '17:30', closed_dates: [], extra_dates: [] };
const minutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const clock = (total) => `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
// Hourly slots from opening time, with the last one starting an hour before closing.
export function slotTimes(settings = DEFAULT_SETTINGS) {
  const slots = [];
  for (let start = minutes(settings.open_time); start + 60 <= minutes(settings.close_time); start += 60) slots.push(clock(start));
  return slots;
}
export const BOOKING_SLOTS = slotTimes();
const isoDay = (day) => new Date(`${day}T12:00:00`).getDay() || 7;
export const isOpenOn = (day, settings = DEFAULT_SETTINGS) => settings.extra_dates.includes(day)
  || (settings.open_days.includes(isoDay(day)) && !settings.closed_dates.includes(day));
const DAY_NAMES = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'];
const listText = (items) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items[0] || '');
export const openDaysText = (settings = DEFAULT_SETTINGS) => listText([...settings.open_days].sort().map((day) => DAY_NAMES[day - 1])) || 'selected days';
export const openingHoursText = (settings = DEFAULT_SETTINGS) => `${openDaysText(settings)}, ${slotLabel(settings.open_time)} to ${slotLabel(settings.close_time)}`;
export const SERVICES = [...SERVICE_PACKAGES.map(([name]) => name), 'MOT', 'MOT and service', 'Service', 'Brake pads, discs and repair', 'Starter motor replacement', 'Alternator replacement', 'Fault finding'];
export const normalizeRegistration = (value) => value.toUpperCase().replace(/\s/g, '');
export const normalizePostcode = (value) => {
  const compact = value.toUpperCase().replace(/\s/g, '');
  return compact.length > 3 ? `${compact.slice(0, -3)} ${compact.slice(-3)}` : compact;
};
export const validPostcode = (value) => /^[A-Z]{1,2}\d[A-Z\d]? \d[A-Z]{2}$/.test(normalizePostcode(value));
export const validRegistration = (value) => /^[A-Z0-9]{2,8}$/.test(normalizeRegistration(value));
export const validEmail = (value) => value.trim().length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
export const localDate = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
export const addDays = (date, days) => {
  const result = new Date(`${date}T12:00:00`);
  result.setDate(result.getDate() + days);
  return localDate(result);
};
// Online booking days. Other days are arranged by the workshop after confirming a job.
export function bookingDates(from = localDate(), weeks = 8, settings = DEFAULT_SETTINGS) {
  return Array.from({ length: weeks * 7 }, (_, i) => addDays(from, i)).filter((day) => isOpenOn(day, settings));
}
export const addMonths = (date, months) => {
  const result = new Date(`${date.slice(0, 7)}-01T12:00:00`);
  result.setMonth(result.getMonth() + months);
  return localDate(result);
};
export function monthDays(date) {
  const first = `${date.slice(0, 7)}-01`;
  const offset = (new Date(`${first}T12:00:00`).getDay() + 6) % 7;
  const days = new Date(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 0).getDate();
  return Array.from({ length: Math.ceil((offset + days) / 7) * 7 }, (_, i) => addDays(first, i - offset));
}
export const dateLabel = (date, options = { day: 'numeric', month: 'long', year: 'numeric' }) =>
  new Date(`${date}T12:00:00`).toLocaleDateString('en-GB', options);
export const money = (amount) => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(Number(amount || 0));
// Completed jobs show their saved copy; other jobs show who booked them.
export function jobContact(job) {
  const record = job.completed_record;
  const customer = job.vehicle?.customer;
  return {
    name: record?.name || job.contact_name || `${customer?.first_name || ''} ${customer?.last_name || ''}`.trim(),
    phone: record?.phone || job.contact_phone || customer?.phone || '',
    email: record?.email || job.contact_email || '',
    reg_no: record?.reg_no || job.vehicle?.reg_no || '',
    make: record?.make || job.vehicle?.make || '',
    model: record?.model || job.vehicle?.model || '',
  };
}
const dateTerms = (date) => (date ? `${date} ${dateLabel(date)} ${dateLabel(date, { day: '2-digit', month: '2-digit', year: 'numeric' })}` : '');
// Every word typed must match, so "ford 120" or "5 nov" narrow the list.
export function jobMatches(job, search, showCosts = false) {
  const { name, reg_no: reg, make, model } = jobContact(job);
  const amount = showCosts ? `${Number(job.amount_due || 0)} ${Number(job.amount_due || 0).toFixed(2)} ${money(job.amount_due)}` : '';
  const text = `${reg} ${make} ${model} ${name} ${job.service_type || ''} ${amount} ${dateTerms(job.booking_date)} ${dateTerms(job.completed_at?.slice(0, 10) || job.job_card?.date_completed)}`.toLowerCase();
  return search.toLowerCase().split(/\s+/).filter(Boolean).every((term) => text.includes(term));
}
export function validateBooking(form, { allowPast = false } = {}) {
  if (!form.first_name.trim() || !form.last_name.trim()) return 'Please enter your first and last name.';
  if (form.first_name.trim().length > 80 || form.last_name.trim().length > 80) return 'Names must be 80 characters or fewer.';
  if (!/^\+?[\d ()-]{7,25}$/.test(form.phone) || form.phone.replace(/\D/g, '').length < 7) return 'Please enter a valid contact phone number.';
  if (!validRegistration(form.reg_no)) return 'Please enter a registration with 2-8 letters or numbers.';
  if (!form.make.trim() || !form.model.trim()) return 'Please enter the vehicle make and model, or use vehicle lookup.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.booking_date) || localDate(new Date(`${form.booking_date}T12:00:00`)) !== form.booking_date || (!allowPast && form.booking_date < localDate())) return allowPast ? 'Please choose a valid booking date.' : 'Please choose today or a future booking date.';
  if (form.year && (!Number.isInteger(Number(form.year)) || Number(form.year) < 1886 || Number(form.year) > new Date().getFullYear() + 1)) return 'Please enter a valid vehicle year.';
  return '';
}

// UK mobiles are stored as 07..., and WhatsApp links need the international form without the plus.
export function whatsappLink(phone, text) {
  let digits = String(phone || '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  else if (digits.startsWith('0')) digits = `44${digits.slice(1)}`;
  return digits.length >= 10 ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : '';
}

// An MOT lasts a year, so each car's latest completed MOT gives its next due date. Cars already booked in for one are left out.
export function motDueList(jobs, today = localDate(), withinDays = 60) {
  const isMot = (job) => /\bMOT\b/i.test(job.service_type || '');
  const latest = new Map();
  const upcoming = new Set();
  for (const job of jobs) {
    if (!isMot(job)) continue;
    const reg = jobContact(job).reg_no;
    if (!CLOSED_STATUSES.includes(job.status)) { upcoming.add(reg); continue; }
    if (job.status !== 'Completed') continue;
    const done = job.completed_at?.slice(0, 10) || job.booking_date;
    if (!latest.has(reg) || latest.get(reg).done < done) latest.set(reg, { job, done });
  }
  const until = addDays(today, withinDays);
  return [...latest.entries()].filter(([reg]) => !upcoming.has(reg)).map(([, { job, done }]) => {
    const due = `${Number(done.slice(0, 4)) + 1}${done.slice(4)}`;
    return { job, contact: jobContact(job), lastMot: done, due, overdue: due < today };
  }).filter((item) => item.due <= until && item.due >= addDays(today, -365)).sort((a, b) => a.due.localeCompare(b.due));
}

const csvCell = (value) => {
  let text = String(value ?? '');
  // Spreadsheets run cells starting with these as formulas, so they are kept as plain text.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};
export function jobsCsv(jobs, showCosts = false) {
  const header = ['Booking date', 'Time', 'Status', 'Registration', 'Make', 'Model', 'Customer', 'Phone', 'Email', 'Address', 'Postcode', 'Service', 'Completed', ...(showCosts ? ['Amount due', 'Payment'] : [])];
  const rows = jobs.map((job) => {
    const who = jobContact(job);
    return [job.booking_date, job.booking_time?.slice(0, 5) || '', job.status, who.reg_no, who.make, who.model, who.name, who.phone, who.email,
      (job.customer_address || '').replaceAll('\n', ', '), job.customer_postcode || '', job.service_type || '', job.completed_at?.slice(0, 10) || '',
      ...(showCosts ? [Number(job.amount_due || 0).toFixed(2), job.payment_status || ''] : [])];
  });
  return `﻿${[header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

// The current date and time at the workshop, whatever the visitor's own time zone.
export function workshopNow(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(now).map((part) => [part.type, part.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

// "Open now until 5:30pm" or when it next opens, for the badge on the home page.
export function openStatus(settings = DEFAULT_SETTINGS, now = new Date()) {
  const { date, time } = workshopNow(now);
  const open = slotLabel(settings.open_time);
  if (isOpenOn(date, settings) && time >= settings.open_time && time < settings.close_time) return { open: true, text: `Open now until ${slotLabel(settings.close_time)}` };
  for (let offset = 0; offset < 120; offset += 1) {
    const day = addDays(date, offset);
    if (!isOpenOn(day, settings) || (offset === 0 && time >= settings.open_time)) continue;
    if (offset === 0) return { open: false, text: `Opens today at ${open}` };
    if (offset === 1) return { open: false, text: `Opens tomorrow at ${open}` };
    return { open: false, text: `Opens ${dateLabel(day, offset < 7 ? { weekday: 'long' } : { weekday: 'long', day: 'numeric', month: 'long' })} at ${open}` };
  }
  return { open: false, text: 'Closed. Call to arrange a visit' };
}

// How a car's MOT date reads after a number-plate check.
export function motState(dueDate, today = localDate()) {
  if (!dueDate) return { tone: 'unknown', text: "We couldn't find an MOT date for this car." };
  const days = Math.round((new Date(`${dueDate}T12:00:00`) - new Date(`${today}T12:00:00`)) / 86400000);
  const when = dateLabel(dueDate);
  if (days < 0) return { tone: 'expired', days, text: `MOT expired on ${when}` };
  if (days === 0) return { tone: 'due', days, text: 'MOT due today' };
  if (days <= 30) return { tone: 'due', days, text: `MOT due in ${days} ${days === 1 ? 'day' : 'days'}, on ${when}` };
  return { tone: 'ok', days, text: `MOT valid until ${when}` };
}
