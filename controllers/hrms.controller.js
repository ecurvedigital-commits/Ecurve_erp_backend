const mongoose = require("mongoose");
const User = require("../models/user.model");
const Attendance = require("../models/attendance.model");
const Salary = require("../models/salary");
const Leave = require("../models/leave.model");
const {
  getCasualLeaveQuota,
  getLeaveDaysInMonth,
  isCasualLeaveType,
} = require("../utils/casualLeaveQuota");

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const getApprovedLeaveByDay = (leaves, year, monthIndex) => {
  const leaveByDay = new Map();

  for (const leave of leaves) {
    if (leave.status !== "approved") {
      continue;
    }

    for (const day of getLeaveDaysInMonth(leave, year, monthIndex)) {
      const currentLeave = leaveByDay.get(day);
      if (!currentLeave || isCasualLeaveType(leave.leaveType)) {
        leaveByDay.set(day, leave);
      }
    }
  }

  return leaveByDay;
};

const canViewHrmsReport = (role) =>
  ["admin", "hr", "trainer", "employee"].includes(role);

const canTrainerViewHrmsUser = async (trainerId, userId) => {
  const user = await User.findById(userId).select("_id role").lean();
  return Boolean(
    user &&
      (["employee", "marketing_employee", "meeting_coordinator"].includes(
        user.role,
      ) ||
        (user.role === "trainer" &&
          user._id.toString() === trainerId.toString())),
  );
};

const getAttendanceRecordStatus = (record) => {
  if (record.attendanceStatus === "present") return "Present";
  if (record.attendanceStatus === "absent") return "Absent";
  return record.punchOutTime || record.punchOutFormattedTime
    ? record.status || "punched-out"
    : "Absent";
};

const getHrmsEmployees = async (req, res) => {
  try {
    if (!["admin", "hr", "trainer"].includes(req.user.role)) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }

    const employeeFilter =
      req.user.role === "trainer"
        ? {
            $or: [
              { role: "employee" },
              { role: "marketing_employee" },
              { role: "meeting_coordinator" },
              { _id: req.user.userId, role: "trainer" },
            ],
          }
        : { role: { $ne: "admin" } };
    const [employees, attendanceUserIds, existingUserIds] = await Promise.all([
      User.find(employeeFilter)
        .select("name email role department employeeId isActive")
        .lean(),
      Attendance.distinct("userId", { userId: { $ne: null } }),
      User.distinct("_id"),
    ]);
    const existingIds = new Set(
      existingUserIds.map((userId) => userId.toString()),
    );
    const archivedEmployees =
      req.user.role === "trainer"
        ? []
        : attendanceUserIds
            .filter((userId) => !existingIds.has(userId.toString()))
            .map((userId) => ({
              _id: userId,
              name: "Deleted Employee",
              role: "employee",
              department: "Unknown",
              employeeId: null,
              isActive: false,
            }));
    const allEmployees = [...employees, ...archivedEmployees];
    const userIds = allEmployees.map((emp) => emp._id);
    const salaries = await Salary.find({ userId: { $in: userIds } }).lean();

    const salaryMap = new Map();
    salaries.forEach((s) => salaryMap.set(s.userId.toString(), s.amount));

    const data = allEmployees.map((emp) => {
      const nameParts = (emp.name || "E").trim().split(" ");
      const avatar =
        nameParts.length > 1
          ? `${nameParts[0][0]}${nameParts[1][0]}`.toUpperCase()
          : nameParts[0].slice(0, 2).toUpperCase();

      const employeeData = {
        _id: emp._id,
        id: emp.employeeId || emp._id.toString().slice(-6).toUpperCase(),
        name: emp.name,
        role: emp.role || "Employee",
        department: emp.department || "General",
        avatar,
        baseSalary: salaryMap.get(emp._id.toString()) || 0,
        isActive: emp.isActive !== false,
      };
      return employeeData;
    });

    res.status(200).json({
      success: true,
      payrollVisible: true,
      count: data.length,
      data,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// The month's attendance and pay for one person; null when there is no such
// person. Shared by the HRMS screen and the salary slips.
const buildMonthlyReport = async (
  userId,
  monthIndex,
  yearNum,
  { openShiftCountsAsPresent = false } = {},
) => {
    const monthName = MONTH_NAMES[monthIndex];
    const daysInMonth = new Date(yearNum, monthIndex + 1, 0).getDate();
    const firstDayIndex = new Date(yearNum, monthIndex, 1).getDay();
    const nextMonthStart = new Date(Date.UTC(yearNum, monthIndex + 1, 1));

    const [foundUser, salaryDoc, attendances, monthLeaves] = await Promise.all([
      User.findById(userId)
        .select("name email role department employeeId createdAt")
        .lean(),
      Salary.findOne({ userId }).lean(),
      Attendance.find({
        userId,
        year: yearNum,
        month: monthName,
      }).lean(),
      Leave.find({
        employeeId: userId,
        startDate: { $lt: nextMonthStart },
      }).lean(),
    ]);

    const hasAttendanceHistory =
      foundUser || attendances.length > 0
        ? true
        : await Attendance.exists({ userId });
    const user =
      foundUser ||
      (hasAttendanceHistory
        ? {
            _id: new mongoose.Types.ObjectId(userId),
            name: "Deleted Employee",
            role: "employee",
            department: "Unknown",
            employeeId: null,
            createdAt: attendances[0]?.punchInTime || new Date(),
          }
        : null);

    if (!user) {
      return null;
    }

    const baseSalary = salaryDoc?.amount || 0;
    const attendanceRecords = attendances
      .slice()
      .sort((first, second) => first.date - second.date)
      .map((record) => ({
        date: record.date,
        fullDateString: record.fullDateString || null,
        day: record.day || null,
        punchInTime: record.punchInTime || null,
        punchOutTime: record.punchOutTime || null,
        inTime: record.time || "-",
        outTime: record.punchOutFormattedTime || "-",
        totalHours: record.totalHours || "-",
        status: getAttendanceRecordStatus(record),
      }));
    const punchInCount = attendances.filter(
      (record) => record.punchInTime || record.time,
    ).length;
    const punchOutCount = attendances.filter(
      (record) => record.punchOutTime || record.punchOutFormattedTime,
    ).length;
    const attendanceMap = new Map();
    attendances.forEach((record) => {
      attendanceMap.set(record.date, record);
    });
    // A salary slip sent during a working day must not treat a shift that is
    // still open as an absence.
    if (openShiftCountsAsPresent) {
      const todayKey = new Date().toLocaleDateString("en-CA", {
        timeZone: "Asia/Kolkata",
      });
      const [y, m, d] = todayKey.split("-").map(Number);
      const open = attendanceMap.get(d);
      if (
        y === yearNum &&
        m === monthIndex + 1 &&
        open?.punchInTime &&
        !open.punchOutTime &&
        !open.attendanceStatus
      ) {
        attendanceMap.set(d, { ...open, attendanceStatus: "present" });
      }
    }
    const approvedLeaveByDay = getApprovedLeaveByDay(
      monthLeaves,
      yearNum,
      monthIndex,
    );
    const leaveQuota = getCasualLeaveQuota(
      monthLeaves,
      yearNum,
      monthIndex,
      user.createdAt,
    );

    const calendar = {};
    let presentCount = 0;
    let absentCount = 0;
    let halfDayCount = 0;
    let leavesCount = 0;
    let paidCasualLeaveDays = 0;
    let weekendsCount = 0;
    let workingDaysCount = 0;
    let markedSundayCount = 0;

    const today = new Date();
    const isCurrentMonth =
      today.getFullYear() === yearNum && today.getMonth() === monthIndex;
    const currentDay = today.getDate();

    for (let day = 1; day <= daysInMonth; day++) {
      const dateObj = new Date(yearNum, monthIndex, day);
      const isSunday = dateObj.getDay() === 0;
      const record = attendanceMap.get(day);

      if (isSunday && !record?.attendanceStatus) {
        weekendsCount++;
        calendar[day] = {
          status: "Weekend",
          inTime: "-",
          outTime: "-",
          hours: "-",
        };
        continue;
      }

      if (isSunday) {
        weekendsCount++;
        markedSundayCount++;
      } else {
        workingDaysCount++;
      }

      if (record) {
        if (
          record.attendanceStatus === "absent" ||
          (!record.attendanceStatus &&
            !record.punchOutTime &&
            !record.punchOutFormattedTime)
        ) {
          absentCount++;
          calendar[day] = {
            status: "Absent",
            inTime: record.time || "-",
            outTime: "-",
            hours: "0h",
          };
          continue;
        }

        const totalHoursNum = record.totalHours
          ? parseFloat(record.totalHours)
          : 0;

        let status = "Present";
        if (
          !record.attendanceStatus &&
          totalHoursNum > 0 &&
          totalHoursNum < 5
        ) {
          status = "Half Day";
          halfDayCount++;
        } else {
          presentCount++;
        }

        calendar[day] = {
          status,
          inTime: record.time || "-",
          outTime: record.punchOutFormattedTime || "-",
          hours: record.totalHours || "-",
        };
      } else {
        const approvedLeave = approvedLeaveByDay.get(day);
        if (approvedLeave) {
          leavesCount++;
          const isPaidCasualLeave = isCasualLeaveType(
            approvedLeave.leaveType,
          );
          if (isPaidCasualLeave) {
            paidCasualLeaveDays++;
          }

          calendar[day] = {
            status: isPaidCasualLeave
              ? "Casual Leave (Paid)"
              : "Leave",
            leaveType: approvedLeave.leaveType,
            reason: approvedLeave.reason,
            inTime: "-",
            outTime: "-",
            hours: "-",
          };
        } else if (isCurrentMonth && day > currentDay) {
          calendar[day] = {
            status: "Upcoming",
            inTime: "-",
            outTime: "-",
            hours: "-",
          };
        } else {
          absentCount++;
          calendar[day] = {
            status: "Absent",
            inTime: "-",
            outTime: "-",
            hours: "0h",
          };
        }
      }
    }

    const perDayRate = daysInMonth > 0 ? baseSalary / daysInMonth : 0;
    const unpaidLeaveDays = leavesCount - paidCasualLeaveDays;
    const unpaidDays =
      absentCount + halfDayCount * 0.5 + unpaidLeaveDays;
    const sundayDeductionDays =
      absentCount > 3 ? Math.max(0, weekendsCount - markedSundayCount) : 0;
    const sundayDeduction = Math.round(sundayDeductionDays * perDayRate);
    const regularDeduction = Math.round(unpaidDays * perDayRate);
    const deduction = regularDeduction + sundayDeduction;
    const totalEarnedSalary = Math.max(0, Math.round(baseSalary - deduction));
    const payableDays = Math.max(
      0,
      daysInMonth - unpaidDays - sundayDeductionDays,
    );

    const nameParts = (user.name || "E").trim().split(" ");
    const avatar =
      nameParts.length > 1
        ? `${nameParts[0][0]}${nameParts[1][0]}`.toUpperCase()
        : nameParts[0].slice(0, 2).toUpperCase();

    const employeeData = {
      _id: user._id,
      id: user.employeeId || user._id.toString().slice(-6).toUpperCase(),
      name: user.name,
      role: user.role || "Employee",
      department: user.department || "General",
      avatar,
    };
    employeeData.baseSalary = baseSalary;

    const reportSummary = {
      workingDays: workingDaysCount,
      weekends: weekendsCount,
      punchInCount,
      punchOutCount,
      present: presentCount,
      absent: absentCount,
      unapprovedAbsenceDays: absentCount,
      halfDay: halfDayCount,
      leaves: leavesCount,
      paidCasualLeaveDays,
      unpaidLeaveDays,
      sundayDeductionTriggered: sundayDeductionDays > 0,
      sundayDeductionDays,
    }

    const reportData = {
      employee: employeeData,
      meta: {
        month: monthName,
        monthIndex,
        year: yearNum,
        daysInMonth,
        firstDayIndex,
      },
      summary: reportSummary,
      leaveQuota,
      salary: {
        base: baseSalary,
        perDayRate: Math.round(perDayRate),
        payableDays,
        totalEarnedSalary,
        deduction,
        regularDeduction,
        sundayDeduction,
        paidCasualLeaveDays,
      },
      attendanceRecords,
      calendar,
      payrollVisible: true,
    };

    return reportData;
};

const getHrmsMonthlyReport = async (req, res) => {
  try {
    if (!canViewHrmsReport(req.user.role)) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }

    const now = new Date();
    const userId =
      req.user.role === "employee" ? req.user.userId : req.query.userId;
    const month = req.query.month ?? now.getMonth();
    const year = req.query.year ?? now.getFullYear();

    if (!userId) {
      return res.status(400).json({
        success: false,
        message: "userId is required",
      });
    }
    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json({
        success: false,
        message: "userId must be a valid ID",
      });
    }
    if (
      req.user.role === "trainer" &&
      !(await canTrainerViewHrmsUser(req.user.userId, userId))
    ) {
      return res.status(404).json({
        success: false,
        message: "Employee not found",
      });
    }

    const monthIndex =
      typeof month === "string" && isNaN(month)
        ? MONTH_NAMES.findIndex((m) => m.toLowerCase() === month.toLowerCase())
        : Number(month);

    if (monthIndex < 0 || monthIndex > 11) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid month provided" });
    }

    const yearNum = Number(year);
    if (!Number.isInteger(yearNum) || yearNum < 1900 || yearNum > 9999) {
      return res.status(400).json({
        success: false,
        message: "Invalid year provided",
      });
    }

    const reportData = await buildMonthlyReport(userId, monthIndex, yearNum);
    if (!reportData) {
      return res
        .status(404)
        .json({ success: false, message: "Employee not found" });
    }

    res.status(200).json({ success: true, data: reportData });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

const getHrmsYearlyReport = async (req, res) => {
  try {
    if (!canViewHrmsReport(req.user.role)) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }

    const userId =
      req.user.role === "employee" ? req.user.userId : req.query.userId;
    const year = req.query.year || new Date().getFullYear();

    if (!userId) {
      return res.status(400).json({
        success: false,
        message: "userId is required",
      });
    }
    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json({
        success: false,
        message: "userId must be a valid ID",
      });
    }
    if (
      req.user.role === "trainer" &&
      !(await canTrainerViewHrmsUser(req.user.userId, userId))
    ) {
      return res.status(404).json({
        success: false,
        message: "Employee not found",
      });
    }

    const yearNum = Number(year);
    if (!Number.isInteger(yearNum) || yearNum < 1900 || yearNum > 9999) {
      return res.status(400).json({
        success: false,
        message: "Invalid year provided",
      });
    }

    const nextYearStart = new Date(Date.UTC(yearNum + 1, 0, 1));

    const [foundUser, salaryDoc, yearlyAttendances, yearlyLeaves] =
      await Promise.all([
      User.findById(userId)
        .select("name email role department employeeId createdAt")
        .lean(),
      Salary.findOne({ userId }).lean(),
      Attendance.find({
        userId,
        year: yearNum,
      }).lean(),
      Leave.find({
        employeeId: userId,
        startDate: { $lt: nextYearStart },
      }).lean(),
    ]);

    const hasAttendanceHistory =
      foundUser || yearlyAttendances.length > 0
        ? true
        : await Attendance.exists({ userId });
    const user =
      foundUser ||
      (hasAttendanceHistory
        ? {
            _id: new mongoose.Types.ObjectId(userId),
            name: "Deleted Employee",
            role: "employee",
            department: "Unknown",
            employeeId: null,
            createdAt: yearlyAttendances[0]?.punchInTime || new Date(),
          }
        : null);

    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: "Employee not found" });
    }

    const baseSalary = salaryDoc?.amount || 0;

    const attendanceByMonth = {};
    MONTH_NAMES.forEach((m) => {
      attendanceByMonth[m] = [];
    });

    yearlyAttendances.forEach((rec) => {
      if (attendanceByMonth[rec.month]) {
        attendanceByMonth[rec.month].push(rec);
      }
    });
    const approvedYearlyLeaves = yearlyLeaves.filter(
      (leave) => leave.status === "approved",
    );

    let totalYearSalary = 0;
    let totalYearPresent = 0;
    let totalYearAbsent = 0;
    let totalYearHalfDays = 0;
    let totalYearLeaves = 0;
    let totalYearPaidCasualLeaveDays = 0;
    let totalYearSundayDeduction = 0;
    let totalYearSundayDeductionDays = 0;
    let totalYearPunchIns = 0;
    let totalYearPunchOuts = 0;
    const reportToday = new Date();

    const monthlyBreakdown = MONTH_NAMES.map((mName, mIdx) => {
      const records = attendanceByMonth[mName] || [];
      const attendanceMap = new Map(records.map((record) => [record.date, record]));
      const attendanceRecords = records
        .slice()
        .sort((first, second) => first.date - second.date)
        .map((record) => ({
          date: record.date,
          fullDateString: record.fullDateString || null,
          day: record.day || null,
          punchInTime: record.punchInTime || null,
          punchOutTime: record.punchOutTime || null,
          inTime: record.time || "-",
          outTime: record.punchOutFormattedTime || "-",
          totalHours: record.totalHours || "-",
          status: getAttendanceRecordStatus(record),
        }));
      const punchInCount = records.filter(
        (record) => record.punchInTime || record.time,
      ).length;
      const punchOutCount = records.filter(
        (record) => record.punchOutTime || record.punchOutFormattedTime,
      ).length;
      const approvedLeaveByDay = getApprovedLeaveByDay(
        approvedYearlyLeaves,
        yearNum,
        mIdx,
      );
      const daysInMonth = new Date(yearNum, mIdx + 1, 0).getDate();

      let present = 0;
      let halfDay = 0;
      let weekends = 0;
      let leaves = 0;
      let paidCasualLeaveDays = 0;
      let unpaidLeaveDays = 0;
      let absent = 0;
      let unapprovedAbsenceDays = 0;
      let markedSundayCount = 0;

      for (let d = 1; d <= daysInMonth; d++) {
        const isSunday = new Date(yearNum, mIdx, d).getDay() === 0;
        const record = attendanceMap.get(d);
        if (isSunday && !record?.attendanceStatus) {
          weekends++;
          continue;
        }

        if (isSunday) {
          weekends++;
          markedSundayCount++;
        }
        if (record) {
          if (
            record.attendanceStatus === "absent" ||
            (!record.attendanceStatus &&
              !record.punchOutTime &&
              !record.punchOutFormattedTime)
          ) {
            absent++;
            const isFutureDate =
              yearNum > reportToday.getFullYear() ||
              (yearNum === reportToday.getFullYear() &&
                (mIdx > reportToday.getMonth() ||
                  (mIdx === reportToday.getMonth() &&
                    d > reportToday.getDate())));
            if (!isFutureDate) {
              unapprovedAbsenceDays++;
            }
            continue;
          }

          const hours = record.totalHours ? parseFloat(record.totalHours) : 0;
          if (
            !record.attendanceStatus &&
            hours > 0 &&
            hours < 5
          ) {
            halfDay++;
          } else {
            present++;
          }
          continue;
        }

        const approvedLeave = approvedLeaveByDay.get(d);
        if (approvedLeave) {
          leaves++;
          if (isCasualLeaveType(approvedLeave.leaveType)) {
            paidCasualLeaveDays++;
          } else {
            unpaidLeaveDays++;
          }
        } else {
          const isUpcoming =
            yearNum === reportToday.getFullYear() &&
            mIdx === reportToday.getMonth() &&
            d > reportToday.getDate();
          if (isUpcoming) continue;
          absent++;
          const isFutureDate =
            yearNum > reportToday.getFullYear() ||
            (yearNum === reportToday.getFullYear() &&
              (mIdx > reportToday.getMonth() ||
                (mIdx === reportToday.getMonth() &&
                  d > reportToday.getDate())));
          if (!isFutureDate) {
            unapprovedAbsenceDays++;
          }
        }
      }

      const perDayRate = daysInMonth > 0 ? baseSalary / daysInMonth : 0;
      const unpaidDays = absent + halfDay * 0.5 + unpaidLeaveDays;
      const sundayDeductionDays =
        unapprovedAbsenceDays > 3
          ? Math.max(0, weekends - markedSundayCount)
          : 0;
      const sundayDeduction = Math.round(sundayDeductionDays * perDayRate);
      const regularDeduction = Math.round(unpaidDays * perDayRate);
      const deduction = regularDeduction + sundayDeduction;
      const earnedSalary = Math.max(0, Math.round(baseSalary - deduction));
      const payableDays = Math.max(
        0,
        daysInMonth - unpaidDays - sundayDeductionDays,
      );

      totalYearSalary += earnedSalary;
      totalYearPresent += present;
      totalYearAbsent += absent;
      totalYearHalfDays += halfDay;
      totalYearLeaves += leaves;
      totalYearPaidCasualLeaveDays += paidCasualLeaveDays;
      totalYearSundayDeduction += sundayDeduction;
      totalYearSundayDeductionDays += sundayDeductionDays;
      totalYearPunchIns += punchInCount;
      totalYearPunchOuts += punchOutCount;

      const leaveQuota = getCasualLeaveQuota(
        yearlyLeaves,
        yearNum,
        mIdx,
        user.createdAt,
      );

      const monthReport = {
        month: mName,
        monthIndex: mIdx,
        daysInMonth,
        present,
        absent,
        unapprovedAbsenceDays,
        halfDay,
        leaves,
        paidCasualLeaveDays,
        unpaidLeaveDays,
        weekends,
        punchInCount,
        punchOutCount,
        attendanceRecords,
        leaveQuota,
        payableDays,
        earnedSalary,
        deduction,
        regularDeduction,
        sundayDeduction,
        sundayDeductionDays,
        sundayDeductionTriggered: sundayDeductionDays > 0,
      };
      return monthReport;
    });

    const nameParts = (user.name || "E").trim().split(" ");
    const avatar =
      nameParts.length > 1
        ? `${nameParts[0][0]}${nameParts[1][0]}`.toUpperCase()
        : nameParts[0].slice(0, 2).toUpperCase();

    const employeeData = {
      _id: user._id,
      id: user.employeeId || user._id.toString().slice(-6).toUpperCase(),
      name: user.name,
      role: user.role || "Employee",
      department: user.department || "General",
      avatar,
      baseSalary,
    };

    const yearSummary = {
      totalYearSalary,
      totalYearPresent,
      totalYearAbsent,
      totalYearHalfDays,
      totalYearLeaves,
      totalYearPaidCasualLeaveDays,
      totalYearSundayDeduction,
      totalYearSundayDeductionDays,
      totalYearPunchIns,
      totalYearPunchOuts,
    };

    res.status(200).json({
      success: true,
      data: {
        employee: employeeData,
        year: yearNum,
        payrollVisible: true,
        yearSummary,
        months: monthlyBreakdown,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = {
  getHrmsEmployees,
  getHrmsMonthlyReport,
  getHrmsYearlyReport,
  buildMonthlyReport,
  canTrainerViewHrmsUser,
  MONTH_NAMES,
};
