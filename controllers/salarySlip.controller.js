const mongoose = require("mongoose");
const SalarySlip = require("../models/salarySlip.model");
const User = require("../models/user.model");
const Salary = require("../models/salary");
const ContentCreatorContract = require("../models/contentCreatorContract.model");
const LeadGeneratorTask = require("../models/leadGeneratorTask.model");
const Notification = require("../models/notification.model");
const salarySlipPdf = require("../utils/salarySlipPdf");
const { roleLabel } = require("../utils/roles");
const {
  buildMonthlyReport,
  canTrainerViewHrmsUser,
  MONTH_NAMES,
} = require("./hrms.controller");

// These roles never punch in, so their pay does not depend on attendance.
const NO_ATTENDANCE_ROLES = ["content_creator", "lead_generator"];

const fail = (res, status, message) =>
  res.status(status).json({ success: false, message });
const serverError = (res, error) =>
  fail(res, 500, error.message || "Server error");

// Creators are paid from their contract unless a salary was set for them.
const monthlySalaryOf = async (user) => {
  const salary = await Salary.findOne({ userId: user._id }).lean();
  if (salary?.amount) return salary.amount;
  if (user.role !== "content_creator") return 0;
  const contract = await ContentCreatorContract.findOne({ creatorId: user._id })
    .sort({ updatedAt: -1 })
    .lean();
  return contract?.monthlySalary || 0;
};

// One day rate for each day with an approved lead, as on the lead panel.
const leadIncentive = async (userId, year, monthIndex) => {
  const month = `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
  const tasks = await LeadGeneratorTask.find({
    leadGeneratorId: userId,
    taskDate: { $gte: `${month}-01`, $lte: `${month}-31` },
  })
    .sort({ taskDate: 1, createdAt: 1 })
    .lean();
  const rates = new Map();
  for (const task of tasks) {
    if (!rates.has(task.taskDate)) {
      rates.set(task.taskDate, Number(task.rateAtSubmission || 0));
    }
  }
  const approved = new Set(
    tasks.filter((task) => task.status === "approved").map((task) => task.taskDate),
  );
  return [...approved].reduce((total, date) => total + rates.get(date), 0);
};

// The figures printed on the slip, or null when no salary has been set.
const buildSlipData = async (user, year, monthIndex) => {
  const base = await monthlySalaryOf(user);
  const incentive =
    user.role === "lead_generator"
      ? Math.round(await leadIncentive(user._id, year, monthIndex))
      : 0;
  if (!base && !incentive) return null;

  let attendance = null;
  let sundayDeduction = 0;
  let attendanceDeduction = 0;
  if (!NO_ATTENDANCE_ROLES.includes(user.role)) {
    const report = await buildMonthlyReport(String(user._id), monthIndex, year, {
      openShiftCountsAsPresent: true,
    });
    const { summary, salary, meta } = report;
    sundayDeduction = Math.min(salary.sundayDeduction, base);
    attendanceDeduction = Math.min(salary.regularDeduction, base - sundayDeduction);
    attendance = {
      daysInMonth: meta.daysInMonth,
      workingDays: summary.workingDays,
      weekends: summary.weekends,
      present: summary.present,
      halfDay: summary.halfDay,
      shortLeave: summary.shortLeave,
      absent: summary.absent,
      paidLeave: summary.paidCasualLeaveDays,
      unpaidLeave: summary.unpaidLeaveDays,
      payableDays: salary.payableDays,
    };
  }

  const grossEarnings = base + incentive;
  const totalDeductions = attendanceDeduction + sundayDeduction;
  return {
    month: MONTH_NAMES[monthIndex],
    year,
    issuedAt: new Date().toISOString(),
    employee: {
      name: user.name,
      id: user.employeeId || String(user._id).slice(-6).toUpperCase(),
      designation: user.designation || roleLabel(user.role),
      department: user.department || "General",
    },
    attendance,
    earnings: [
      ["Monthly salary", base],
      ...(incentive ? [["Lead incentive", incentive]] : []),
    ],
    deductions: [
      ["Absent / short hours / unpaid leave", attendanceDeduction],
      ["Weekly off (Sunday)", sundayDeduction],
    ],
    grossEarnings,
    totalDeductions,
    netPay: Math.max(0, grossEarnings - totalDeductions),
  };
};

const readPeriod = ({ month, year }) => {
  const monthIndex = Number(month);
  const yearNum = Number(year);
  const valid =
    month !== undefined &&
    month !== "" &&
    Number.isInteger(monthIndex) &&
    monthIndex >= 0 &&
    monthIndex <= 11 &&
    Number.isInteger(yearNum) &&
    yearNum >= 2000 &&
    yearNum <= 9999;
  return valid ? { monthIndex, year: yearNum } : null;
};

// Everyone a "send to everyone" reaches. A trainer covers the team and
// themselves, not other trainers.
const everyoneFilter = (req) =>
  req.user.role === "trainer"
    ? {
        $or: [
          { role: { $nin: ["admin", "trainer"] } },
          { _id: req.user.userId },
        ],
      }
    : { role: { $ne: "admin" } };

// One person when userId is given, otherwise everyone.
const sendSlips = async (req, res) => {
  try {
    const period = readPeriod(req.body || {});
    if (!period) return fail(res, 400, "Valid month (0-11) and year are required");
    const { monthIndex, year } = period;
    const [nowYear, nowMonth] = new Date()
      .toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
      .split("-")
      .map(Number);
    if (year * 12 + monthIndex > nowYear * 12 + nowMonth - 1) {
      return fail(res, 400, "That month has not started yet");
    }

    const { userId } = req.body;
    let users;
    if (userId) {
      if (!mongoose.isValidObjectId(userId)) {
        return fail(res, 400, "userId must be a valid ID");
      }
      if (
        req.user.role === "trainer" &&
        !(await canTrainerViewHrmsUser(req.user.userId, userId))
      ) {
        return fail(res, 404, "Employee not found");
      }
      users = await User.find({ _id: userId, role: { $ne: "admin" } }).lean();
    } else {
      users = await User.find({
        isActive: { $ne: false },
        ...everyoneFilter(req),
      }).lean();
    }
    if (!users.length) return fail(res, 404, "Employee not found");

    const sent = [];
    const skipped = [];
    // One at a time, to go easy on the database.
    for (const user of users) {
      const data = await buildSlipData(user, year, monthIndex);
      if (!data) {
        skipped.push({ name: user.name, reason: "Salary not set" });
        continue;
      }
      await SalarySlip.findOneAndUpdate(
        { userId: user._id, year, monthIndex },
        { data, sentBy: req.user.userId },
        { upsert: true },
      );
      await Notification.create({
        recipientId: user._id,
        senderId: req.user.userId,
        type: "salary_slip",
        title: "Salary slip available",
        message: `Your salary slip for ${data.month} ${year} is ready to download from your dashboard.`,
      }).catch((error) =>
        console.error("Salary slip notification failed:", error.message),
      );
      sent.push({ name: user.name });
    }

    return res.json({ success: true, sent, skipped });
  } catch (error) {
    return serverError(res, error);
  }
};

const toRow = (slip) => ({
  _id: slip._id,
  userId: slip.userId,
  year: slip.year,
  monthIndex: slip.monthIndex,
  month: MONTH_NAMES[slip.monthIndex],
  netPay: slip.data.netPay,
  sentAt: slip.updatedAt,
});

const listMine = async (req, res) => {
  try {
    const slips = await SalarySlip.find({ userId: req.user.userId })
      .sort({ year: -1, monthIndex: -1 })
      .lean();
    return res.json({ success: true, slips: slips.map(toRow) });
  } catch (error) {
    return serverError(res, error);
  }
};

// The slip already sent to one person for one month, for the HRMS screen.
const findSent = async (req, res) => {
  try {
    const period = readPeriod(req.query);
    const { userId } = req.query;
    if (!period || !mongoose.isValidObjectId(userId)) {
      return fail(res, 400, "userId, month and year are required");
    }
    if (
      req.user.role === "trainer" &&
      !(await canTrainerViewHrmsUser(req.user.userId, userId))
    ) {
      return fail(res, 404, "Employee not found");
    }
    const slip = await SalarySlip.findOne({ userId, ...period }).lean();
    return res.json({ success: true, slip: slip ? toRow(slip) : null });
  } catch (error) {
    return serverError(res, error);
  }
};

const downloadSlip = async (req, res) => {
  try {
    const slip = mongoose.isValidObjectId(req.params.slipId)
      ? await SalarySlip.findById(req.params.slipId).lean()
      : null;
    const { userId, role } = req.user;
    const allowed =
      slip &&
      (String(slip.userId) === userId ||
        role === "admin" ||
        (role === "trainer" &&
          (await canTrainerViewHrmsUser(userId, slip.userId))));
    if (!allowed) return fail(res, 404, "Salary slip not found");

    const pdf = await salarySlipPdf(slip.data);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="salary-slip-${slip.data.month}-${slip.year}.pdf"`,
    );
    return res.send(pdf);
  } catch (error) {
    return serverError(res, error);
  }
};

// All slips sent for one month, with who they belong to.
const listMonth = async (req, res) => {
  try {
    const period = readPeriod(req.query);
    if (!period) return fail(res, 400, "Valid month (0-11) and year are required");
    const filter = { ...period };
    if (req.user.role === "trainer") {
      const users = await User.find(everyoneFilter(req)).select("_id").lean();
      filter.userId = { $in: users.map((user) => user._id) };
    }
    const slips = await SalarySlip.find(filter).lean();
    return res.json({
      success: true,
      slips: slips
        .map((slip) => ({
          ...toRow(slip),
          name: slip.data.employee.name,
          designation: slip.data.employee.designation,
        }))
        .sort((first, second) => first.name.localeCompare(second.name)),
    });
  } catch (error) {
    return serverError(res, error);
  }
};

// Takes slips back from the dashboards, along with their notifications.
const removeSlips = async (slips) => {
  if (!slips.length) return;
  await SalarySlip.deleteMany({ _id: { $in: slips.map((slip) => slip._id) } });
  await Notification.deleteMany({
    type: "salary_slip",
    $or: slips.map((slip) => ({
      recipientId: slip.userId,
      message: new RegExp(`for ${MONTH_NAMES[slip.monthIndex]} ${slip.year} `),
    })),
  });
};

const deleteSlip = async (req, res) => {
  try {
    const slip = mongoose.isValidObjectId(req.params.slipId)
      ? await SalarySlip.findById(req.params.slipId).lean()
      : null;
    const allowed =
      slip &&
      (req.user.role === "admin" ||
        (await canTrainerViewHrmsUser(req.user.userId, slip.userId)));
    if (!allowed) return fail(res, 404, "Salary slip not found");
    await removeSlips([slip]);
    return res.json({ success: true, deleted: 1 });
  } catch (error) {
    return serverError(res, error);
  }
};

// Every slip of one month, for when "send to everyone" was a mistake.
const deleteMonth = async (req, res) => {
  try {
    const period = readPeriod(req.query);
    if (!period) return fail(res, 400, "Valid month (0-11) and year are required");
    const filter = { ...period };
    if (req.user.role === "trainer") {
      const users = await User.find(everyoneFilter(req)).select("_id").lean();
      filter.userId = { $in: users.map((user) => user._id) };
    }
    const slips = await SalarySlip.find(filter).lean();
    await removeSlips(slips);
    return res.json({ success: true, deleted: slips.length });
  } catch (error) {
    return serverError(res, error);
  }
};

module.exports = {
  sendSlips,
  listMine,
  findSent,
  listMonth,
  downloadSlip,
  deleteSlip,
  deleteMonth,
  buildSlipData,
};
