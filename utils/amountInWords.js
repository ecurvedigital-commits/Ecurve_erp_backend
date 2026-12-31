const ONES = [
  "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
  "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
  "Seventeen", "Eighteen", "Nineteen",
];
const TENS = [
  "", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty",
  "Ninety",
];

const belowThousand = (n) =>
  [
    n >= 100 ? `${ONES[Math.floor(n / 100)]} Hundred` : "",
    n % 100 < 20
      ? ONES[n % 100]
      : `${TENS[Math.floor((n % 100) / 10)]} ${ONES[n % 10]}`,
  ]
    .join(" ")
    .trim();

// Indian grouping: crore, lakh, thousand.
const words = (n) =>
  [
    n >= 1e7 ? `${words(Math.floor(n / 1e7))} Crore` : "",
    n % 1e7 >= 1e5 ? `${belowThousand(Math.floor((n % 1e7) / 1e5))} Lakh` : "",
    n % 1e5 >= 1e3 ? `${belowThousand(Math.floor((n % 1e5) / 1e3))} Thousand` : "",
    belowThousand(n % 1e3),
  ]
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ");

module.exports = (amount) => {
  const rupees = Math.max(0, Math.round(amount || 0));
  return `Rupees ${rupees ? words(rupees) : "Zero"} Only`;
};
