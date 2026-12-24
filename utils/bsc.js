// Balanced Scorecard (BSC) – metric definitions, scoring and improvement tips.
// Score = sum(weight * achievement% / 100). Weights of one employee add up to 100.

const BSC_METRICS = [
  {
    key: "attendance",
    label: "Attendance",
    tip: "Roz time par punch-in karo aur bina information ke leave/absent mat ho.",
  },
  {
    key: "sales",
    label: "Sales",
    tip: "Daily leads/follow-ups badhao aur target close karne par focus karo.",
  },
  {
    key: "discipline",
    label: "Discipline",
    tip: "Office timing, dress code aur team rules follow karo, late aana avoid karo.",
  },
  {
    key: "ontimeDelivery",
    label: "On-time Delivery",
    tip: "Tasks/projects deadline se pehle submit karo, daily task update time par daalo.",
  },
  {
    key: "customerRelation",
    label: "Customer Relation",
    tip: "Client calls/messages ka jaldi reply do aur promises time par poore karo.",
  },
  {
    key: "customerRetainer",
    label: "Customer Retainer",
    tip: "Existing clients se regular follow-up rakho taaki wo project continue rakhein.",
  },
  {
    key: "marketing",
    label: "Marketing",
    tip: "Marketing targets (posts/outreach) daily complete karo aur submission time par do.",
  },
  {
    key: "office5s",
    label: "Office 5S",
    tip: "Desk saaf rakho, cheezein jagah par rakho aur office ko organised rakho.",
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
