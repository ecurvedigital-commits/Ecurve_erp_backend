const User = require("../models/user.model");
const Attendance = require("../models/attendance.model");
const Leave = require("../models/leave.model");

const getTodayInIndia = () => {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const dateParts = Object.fromEntries(
    parts
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  );
  const monthNumber = Number(dateParts.month);
  const dateNumber = Number(dateParts.day);

  return {
    date: `${dateParts.year}-${dateParts.month}-${dateParts.day}`,
    day: dateParts.weekday,
    dateNumber,
    month: new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Kolkata",
      month: "long",
    }).format(now),
    monthNumber,
    year: Number(dateParts.year),
  };
};

const getTodayEmployeeAbsences = async () => {
  const today = getTodayInIndia();
  const employees = await User.find({
    role: "employee",
    isActive: { $ne: false },
  })
    .select("_id name email department employeeId")
    .sort({ name: 1 })
    .lean();

  if (employees.length === 0) {
    return {
      date: today.date,
      day: today.day,
      isWorkingDay: today.day !== "Sunday",
      totalEmployees: employees.length,
      presentCount: 0,
      onApprovedLeaveCount: 0,
      absentCount: 0,
      absentEmployees: [],
    };
  }

  const employeeIds = employees.map((employee) => employee._id);
  const attendanceDate = new Date(
    Date.UTC(today.year, today.monthNumber - 1, today.dateNumber),
  );
  const [punchedInIds, approvedLeaveIds] = await Promise.all([
    Attendance.distinct("userId", {
      userId: { $in: employeeIds },
      date: today.dateNumber,
      month: today.month,
      year: today.year,
      $or: [
        { punchInTime: { $exists: true, $ne: null } },
        { time: { $exists: true, $ne: "" } },
      ],
    }),
    Leave.distinct("employeeId", {
      employeeId: { $in: employeeIds },
      status: "approved",
      startDate: { $lte: attendanceDate },
      endDate: { $gte: attendanceDate },
    }),
  ]);
  const punchedInSet = new Set(punchedInIds.map(String));
  const approvedLeaveSet = new Set(approvedLeaveIds.map(String));
  const onApprovedLeaveCount = employees.filter(
    (employee) =>
      approvedLeaveSet.has(employee._id.toString()) &&
      !punchedInSet.has(employee._id.toString()),
  ).length;
  const absentEmployees = employees
    .filter(
      (employee) =>
        today.day !== "Sunday" &&
        !punchedInSet.has(employee._id.toString()) &&
        !approvedLeaveSet.has(employee._id.toString()),
    )
    .map((employee) => ({ ...employee, status: "Absent" }));

  return {
    date: today.date,
    day: today.day,
    isWorkingDay: today.day !== "Sunday",
    totalEmployees: employees.length,
    presentCount: punchedInSet.size,
    onApprovedLeaveCount,
    absentCount: absentEmployees.length,
    absentEmployees,
  };
};

module.exports = { getTodayEmployeeAbsences };
