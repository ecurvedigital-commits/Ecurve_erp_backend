// Balanced Scorecard (BSC) – metric definitions, scoring and improvement tips.
// Score = sum(weight * achievement% / 100). Weights of one employee add up to 100.

const BSC_METRICS = [
  {
    key: "attendance",
    label: "Attendance",
    tip: "Punch in on time every day and avoid leave or absence without informing.",
  },
  {
    key: "sales",
    label: "Sales",
    tip: "Increase daily leads and follow-ups, and focus on closing your target.",
  },
  {
    key: "discipline",
    label: "Discipline",
    tip: "Follow office timing, dress code and team rules, and avoid coming late.",
  },
  {
    key: "ontimeDelivery",
    label: "On-time Delivery",
    tip: "Submit tasks and projects before the deadline and post daily task updates on time.",
  },
  {
    key: "customerRelation",
    label: "Customer Relation",
    tip: "Reply to client calls and messages quickly and fulfil promises on time.",
  },
  {
    key: "customerRetainer",
    label: "Customer Retainer",
    tip: "Follow up regularly with existing clients so they keep continuing their projects.",
  },
  {
    key: "marketing",
    label: "Marketing",
    tip: "Complete marketing targets (posts/outreach) daily and submit them on time.",
  },
  {
    key: "office5s",
    label: "Office 5S",
    tip: "Keep your desk clean, keep things in their place and keep the office organised.",
  },
];

const METRIC_KEYS = BSC_METRICS.map((m) => m.key);
const METRIC_BY_KEY = Object.fromEntries(BSC_METRICS.map((m) => [m.key, m]));

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

const computeTotal = (metrics = []) =>
  round2(
    metrics.reduce(
      (sum, m) => sum + (Number(m.weight) * Number(m.achievement)) / 100,
      0,
    ),
  );

// Metrics where the employee is losing the most points, with a tip each.
const buildImprovements = (metrics = [], limit = 3) =>
  metrics
    .map((m) => {
      const def = METRIC_BY_KEY[m.key] || {};
      const earned = round2((m.weight * m.achievement) / 100);
      return {
        key: m.key,
        label: def.label || m.key,
        weight: m.weight,
        achievement: m.achievement,
        earned,
        lost: round2(m.weight - earned),
        tip: def.tip || "",
      };
    })
    .filter((m) => m.lost > 0)
    .sort((a, b) => b.lost - a.lost)
    .slice(0, limit);

module.exports = {
  BSC_METRICS,
  METRIC_KEYS,
  METRIC_BY_KEY,
  computeTotal,
  buildImprovements,
  round2,
};
