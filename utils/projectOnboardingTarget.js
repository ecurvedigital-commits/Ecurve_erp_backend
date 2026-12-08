const ClientProject = require("../models/clientProject.model");
const ProjectOnboardingTarget = require("../models/projectOnboardingTarget.model");

const { PROJECT_CATEGORIES } = require("./projectCategories");

const getIndiaDate = () => {
  const dateParts = {};
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  for (const part of parts) {
    if (part.type !== "literal") {
      dateParts[part.type] = part.value;
    }
  }

  return `${dateParts.year}-${dateParts.month}-${dateParts.day}`;
};

const isValidMonth = (month) =>
  typeof month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(month);

const isValidDateOnly = (date) => {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return false;
  }

  const parsedDate = new Date(`${date}T00:00:00.000Z`);
  return (
    !Number.isNaN(parsedDate.getTime()) &&
    parsedDate.toISOString().slice(0, 10) === date
  );
};

const getMonthRange = (month) => {
  const [year, monthNumber] = month.split("-").map(Number);
  const nextMonthStart = new Date(Date.UTC(year, monthNumber, 1));
  const nextMonthDate = nextMonthStart.toISOString().slice(0, 10);

  return {
    start: new Date(`${month}-01T00:00:00+05:30`),
    end: new Date(`${nextMonthDate}T00:00:00+05:30`),
  };
};

const toIndiaDate = (value) =>
  new Date(new Date(value).getTime() + 330 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

const getDaysInMonth = (month) => {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
};

// Projects due from day 1 up to `day`. The monthly target is spread over all
// calendar days, so the daily shares always add up to exactly the target.
const getExpectedByDay = (target, day, daysInMonth) =>
  Math.ceil((target * day) / daysInMonth);

const getDailyStatus = (target, achieved) => {
  if (achieved >= target) {
    return target === 0 && achieved === 0 ? "no_target_today" : "target_success";
  }
  return achieved === 0 ? "target_missed" : "partial";
};

const buildProjectOnboardingSummary = ({
  month,
  date,
  today,
  targetRecord,
  projects,
}) => {
  const daysInMonth = getDaysInMonth(month);
  const monthEnded = month < today.slice(0, 7);
  // Work is due up to the selected date, else the whole of a past month, else
  // nothing for a future month.
  const dueDate = date || (monthEnded ? `${month}-${daysInMonth}` : null);
  const dueDay = dueDate ? Number(dueDate.slice(8)) : 0;

  const storedTargets = targetRecord?.categoryTargets || {};
  const categoryTargets =
    storedTargets instanceof Map
      ? Object.fromEntries(storedTargets)
      : storedTargets;

  const datedProjects = projects.map((project) => ({
    ...project,
    uploadDate: toIndiaDate(project.createdAt),
  }));
  const dayProjects = datedProjects.filter(
    (project) => project.uploadDate === date,
  );

  const categories = PROJECT_CATEGORIES.map(({ key, label }) => {
    const target = categoryTargets[key] || 0;
    const own = datedProjects.filter((project) => project.category === key);
    const achievedTillDate = own.filter(
      (project) => dueDate && project.uploadDate <= dueDate,
    ).length;
    const expected = getExpectedByDay(target, dueDay, daysInMonth);
    const dailyTarget = date
      ? expected - getExpectedByDay(target, dueDay - 1, daysInMonth)
      : 0;
    const dailyAchieved = dayProjects.filter(
      (project) => project.category === key,
    ).length;

    return {
      key,
      label,
      target,
      achieved: own.length,
      remaining: Math.max(target - own.length, 0),
      delayed: Math.max(expected - achievedTillDate, 0),
      daily: {
        target: dailyTarget,
        achieved: dailyAchieved,
        status: !date
          ? "not_applicable"
          : target === 0
            ? "target_not_set"
            : getDailyStatus(dailyTarget, dailyAchieved),
      },
    };
  });

  const targeted = categories.filter((category) => category.target > 0);
  const sum = (getValue) =>
    targeted.reduce((total, category) => total + getValue(category), 0);
  const hasTarget = targeted.length > 0;
  const remainingProjects = hasTarget ? sum((c) => c.remaining) : null;
  const dailyTargetProjects = hasTarget ? sum((c) => c.daily.target) : null;
  const dailyAchievedProjects = sum((c) => c.daily.achieved);
  // A surplus in one category must not cover a shortfall in another.
  const dailyShortfall = sum((c) =>
    Math.max(c.daily.target - c.daily.achieved, 0),
  );

  return {
    month,
    targetProjects: hasTarget ? sum((c) => c.target) : null,
    achievedProjects: hasTarget ? sum((c) => c.achieved) : projects.length,
    remainingProjects,
    delayedProjects: hasTarget ? sum((c) => c.delayed) : null,
    categories,
    uncategorizedProjects: datedProjects.filter((project) => !project.category)
      .length,
    daily: {
      date,
      targetProjects: dailyTargetProjects,
      achievedProjects: date ? dailyAchievedProjects : null,
      status: !hasTarget
        ? "target_not_set"
        : !date
          ? "not_applicable"
          : dailyShortfall === 0
            ? getDailyStatus(dailyTargetProjects, dailyAchievedProjects)
            : dailyAchievedProjects === 0
              ? "target_missed"
              : "partial",
      projects: dayProjects.map((project) => ({
        _id: project._id,
        clientName: project.clientName,
        projectName: project.projectName,
        category: project.category || null,
        description: project.description || "",
      })),
    },
    monthlyStatus: !hasTarget
      ? "target_not_set"
      : remainingProjects === 0
        ? "target_success"
        : monthEnded
          ? "target_missed"
          : "in_progress",
    daysInMonth,
    targetCreatedAt: targetRecord ? targetRecord.createdAt : null,
    targetUpdatedAt: targetRecord ? targetRecord.updatedAt : null,
  };
};

const getProjectOnboardingSummary = async ({ month, date } = {}) => {
  const today = getIndiaDate();
  const selectedMonth = month || (date ? date.slice(0, 7) : today.slice(0, 7));
  if (!isValidMonth(selectedMonth)) {
    throw new Error("month must be in YYYY-MM format");
  }

  if (date !== undefined && !isValidDateOnly(date)) {
    throw new Error("date must be a valid YYYY-MM-DD date");
  }
  if (date && date.slice(0, 7) !== selectedMonth) {
    throw new Error("date must belong to the selected month");
  }

  const selectedDate =
    date || (selectedMonth === today.slice(0, 7) ? today : null);
  const { start, end } = getMonthRange(selectedMonth);
  const [targetRecord, projects] = await Promise.all([
    ProjectOnboardingTarget.findOne({ month: selectedMonth }).lean(),
    ClientProject.find(
      { createdAt: { $gte: start, $lt: end } },
      "clientName projectName category description createdAt",
    )
      .sort({ createdAt: -1 })
      .lean(),
  ]);

  return buildProjectOnboardingSummary({
    month: selectedMonth,
    date: selectedDate,
    today,
    targetRecord,
    projects,
  });
};

module.exports = {
  getIndiaDate,
  isValidMonth,
  isValidDateOnly,
  getProjectOnboardingSummary,
  buildProjectOnboardingSummary,
};
