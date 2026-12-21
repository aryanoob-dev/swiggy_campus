/**
 * lib/format.js
 * Indian money and readable date formatting used across Campus Connect.
 */

const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const number = new Intl.NumberFormat('en-IN');
const date = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

export const formatMoney = (value) => (value == null ? '—' : rupees.format(value)); // ₹1,50,000
export const formatNumber = (value) => (value == null ? '—' : number.format(value));
export const formatDate = (value) => (value ? date.format(new Date(value)) : '—'); // 12 Feb 2027
