const ClientProject = require("../models/clientProject.model");
const ProjectOnboardingTarget = require("../models/projectOnboardingTarget.model");

const DAILY_WORKING_DAYS = 26;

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
  const targetRecord = await ProjectOnboardingTarget.findOne({
    month: selectedMonth,
  }).lean();
  const [monthlyAchieved, dailyAchieved] = await Promise.all([
    ClientProject.countDocuments({ createdAt: { $gte: start, $lt: end } }),
    selectedDate
      ? ClientProject.countDocuments({
          createdAt: {
            $gte: new Date(`${selectedDate}T00:00:00+05:30`),
            $lt: new Date(
              new Date(`${selectedDate}T00:00:00+05:30`).getTime() +
                24 * 60 * 60 * 1000,
            ),
          },
        })
      : Promise.resolve(null),
  ]);

  const targetProjects = targetRecord ? targetRecord.targetProjects : null;
  const dailyTargetProjects =
    targetProjects === null
      ? null
      : Math.floor(targetProjects / DAILY_WORKING_DAYS);
  const todayMonth = today.slice(0, 7);
  const monthEnded = selectedMonth < todayMonth;
  const monthlyStatus =
    targetProjects === null
      ? "target_not_set"
      : monthlyAchieved >= targetProjects
        ? "target_success"
        : monthEnded
          ? "target_missed"
          : "in_progress";

  return {
    month: selectedMonth,
    targetProjects,
    achievedProjects: monthlyAchieved,
    remainingProjects:
      targetProjects === null
        ? null
        : Math.max(targetProjects - monthlyAchieved, 0),
    daily: {
      date: selectedDate,
      targetProjects: dailyTargetProjects,
      achievedProjects: dailyAchieved,
      status:
        targetProjects === null
          ? "target_not_set"
          : selectedDate === null
            ? "not_applicable"
            : dailyAchieved >= dailyTargetProjects
              ? "target_success"
              : "target_missed",
    },
    monthlyStatus,
    workingDaysPerMonth: DAILY_WORKING_DAYS,
    targetCreatedAt: targetRecord ? targetRecord.createdAt : null,
    targetUpdatedAt: targetRecord ? targetRecord.updatedAt : null,
  };
};

module.exports = {
  getIndiaDate,
  isValidMonth,
  isValidDateOnly,
  getProjectOnboardingSummary,
};
