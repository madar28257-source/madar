// ==========================================
// 🏆 تنسيق أرقام الأموال في منصة MADAR
// لوحة الترتيب الحية موجودة في lab.html ويتم تحديثها من tycoon.js
// ==========================================

const SUFFIXES = [
  '', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc', 'Ud', 'Dd', 'Td',
];

export function formatMoney(amount) {
  const parsed = Number(amount);
  const num = Number.isNaN(parsed) ? 0 : parsed;
  if (!Number.isFinite(num)) return '∞$';
  if (Math.abs(num) < 1000) return `${Math.floor(num)}$`;

  const tier = Math.min(
    SUFFIXES.length - 1,
    Math.floor(Math.log10(Math.abs(num)) / 3)
  );
  const scaled = num / Math.pow(10, tier * 3);
  const formatted = scaled >= 100
    ? scaled.toFixed(0)
    : scaled >= 10
      ? scaled.toFixed(1)
      : scaled.toFixed(2);

  return `${formatted.replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')}${SUFFIXES[tier]}$`;
}
