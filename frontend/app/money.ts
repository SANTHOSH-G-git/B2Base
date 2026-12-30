const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
  'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function words(n: number): string {
  if (n < 20) return ONES[n];
  if (n < 100) return [TENS[Math.floor(n / 10)], ONES[n % 10]].filter(Boolean).join(' ');
  // Indian grouping: hundred, thousand, lakh, crore.
  const [size, name] = n < 1000 ? [100, 'Hundred'] : n < 1e5 ? [1000, 'Thousand'] : n < 1e7 ? [1e5, 'Lakh'] : [1e7, 'Crore'];
  return [words(Math.floor(n / (size as number))), name, words(n % (size as number))].filter(Boolean).join(' ');
}

export function amountInWords(value: number) {
  const paise = Math.round(value * 100);
  const rupees = Math.floor(paise / 100);
  const rest = paise % 100;
  return `Rupees ${words(rupees) || 'Zero'}${rest ? ` and ${words(rest)} Paise` : ''} only`;
}
