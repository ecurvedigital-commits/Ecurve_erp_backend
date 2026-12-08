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
    // Every staff role is expected to attend; only admins are left out.
    role: { $ne: "admin" },
    isActive: { $ne: false },
  })
    .select("_id name email phone role designation department employeeId")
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
  const [attendanceRecords, approvedLeaveIds] = await Promise.all([
    Attendance.find({
      userId: { $in: employeeIds },
      date: today.dateNumber,
      month: today.month,
      year: today.year,
    })
      .select("userId attendanceStatus punchInTime time")
      .lean(),
    Leave.distinct("employeeId", {
      employeeId: { $in: employeeIds },
      status: "approved",
      startDate: { $lte: attendanceDate },
      endDate: { $gte: attendanceDate },
    }),
  ]);
  const presentSet = new Set();
  const explicitlyAbsentSet = new Set();
  attendanceRecords.forEach((record) => {
    const userId = record.userId.toString();
    if (record.attendanceStatus === "absent") {
      explicitlyAbsentSet.add(userId);
    } else if (
      record.attendanceStatus === "present" ||
      record.punchInTime ||
      record.time
    ) {
      presentSet.add(userId);
    }
  });
  const approvedLeaveSet = new Set(approvedLeaveIds.map(String));
  const onApprovedLeaveCount = employees.filter(
    (employee) => {
      const userId = employee._id.toString();
      return (
        approvedLeaveSet.has(userId) &&
        !presentSet.has(userId) &&
        !explicitlyAbsentSet.has(userId)
      );
    },
  ).length;
  const absentEmployees = employees
    .filter(
      (employee) => {
        const userId = employee._id.toString();
        return (
          explicitlyAbsentSet.has(userId) ||
          (today.day !== "Sunday" &&
            !presentSet.has(userId) &&
            !approvedLeaveSet.has(userId))
        );
      },
    )
    .map((employee) => ({ ...employee, status: "Absent" }));

  return {
    date: today.date,
    day: today.day,
    isWorkingDay: today.day !== "Sunday",
    totalEmployees: employees.length,
    presentCount: presentSet.size,
    onApprovedLeaveCount,
    absentCount: absentEmployees.length,
    absentEmployees,
  };
};

module.exports = { getTodayEmployeeAbsences };
