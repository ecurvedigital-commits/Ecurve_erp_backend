const User = require("../models/user.model");
const Attendance = require("../models/attendance.model");
const Salary = require("../models/salary");
const Leave = require("../models/leave.model");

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

const isCasualLeaveType = (leaveType) =>
  typeof leaveType === "string" &&
  ["cl", "casual leave"].includes(leaveType.trim().toLowerCase());

const getLeaveDaysInMonth = (leave, year, monthIndex) => {
  const monthStart = Date.UTC(year, monthIndex, 1);
  const nextMonthStart = Date.UTC(year, monthIndex + 1, 1);
  const start = new Date(leave.startDate);
  const end = new Date(leave.endDate);
  const leaveStart = Date.UTC(
    start.getUTCFullYear(),
    start.getUTCMonth(),
    start.getUTCDate(),
  );
  const leaveEnd = Date.UTC(
    end.getUTCFullYear(),
    end.getUTCMonth(),
    end.getUTCDate(),
  );
  const firstDay = Math.max(monthStart, leaveStart);
  const lastDay = Math.min(
    nextMonthStart - 24 * 60 * 60 * 1000,
    leaveEnd,
  );
  const days = [];

  for (
    let timestamp = firstDay;
    timestamp <= lastDay;
    timestamp += 24 * 60 * 60 * 1000
  ) {
    days.push(new Date(timestamp).getUTCDate());
  }

  return days;
};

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
  ["admin", "hr", "employee"].includes(role);

const getHrmsEmployees = async (req, res) => {
  try {
    if (!["admin", "hr"].includes(req.user.role)) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }

    const employees = await User.find({ role: { $ne: "admin" } })
      .select("name email role department employeeId")
      .lean();

    const userIds = employees.map((emp) => emp._id);
    const salaries = await Salary.find({ userId: { $in: userIds } }).lean();

    const salaryMap = new Map();
    salaries.forEach((s) => salaryMap.set(s.userId.toString(), s.amount));

    const data = employees.map((emp) => {
      const nameParts = (emp.name || "E").trim().split(" ");
      const avatar =
        nameParts.length > 1
          ? `${nameParts[0][0]}${nameParts[1][0]}`.toUpperCase()
          : nameParts[0].slice(0, 2).toUpperCase();

      return {
        _id: emp._id,
        id: emp.employeeId || emp._id.toString().slice(-6).toUpperCase(),
        name: emp.name,
        role: emp.role || "Employee",
        department: emp.department || "General",
        avatar,
        baseSalary: salaryMap.get(emp._id.toString()) || 0,
      };
    });

    res.status(200).json({ success: true, count: data.length, data });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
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

    const monthIndex =
      typeof month === "string" && isNaN(month)
        ? MONTH_NAMES.findIndex((m) => m.toLowerCase() === month.toLowerCase())
        : Number(month);

    if (monthIndex < 0 || monthIndex > 11) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid month provided" });
    }

    const monthName = MONTH_NAMES[monthIndex];
    const yearNum = Number(year);
    if (!Number.isInteger(yearNum) || yearNum < 1900 || yearNum > 9999) {
      return res.status(400).json({
        success: false,
        message: "Invalid year provided",
      });
    }

    const daysInMonth = new Date(yearNum, monthIndex + 1, 0).getDate();
    const firstDayIndex = new Date(yearNum, monthIndex, 1).getDay();
    const monthStart = new Date(Date.UTC(yearNum, monthIndex, 1));
    const nextMonthStart = new Date(Date.UTC(yearNum, monthIndex + 1, 1));

    const [user, salaryDoc, attendances, monthLeaves] = await Promise.all([
      User.findById(userId)
        .select("name email role department employeeId")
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
        endDate: { $gte: monthStart },
      }).lean(),
    ]);

    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: "Employee not found" });
    }

    const baseSalary = salaryDoc?.amount || 0;
    const attendanceMap = new Map();
    attendances.forEach((record) => {
      attendanceMap.set(record.date, record);
    });
    const approvedLeaveByDay = getApprovedLeaveByDay(
      monthLeaves,
      yearNum,
      monthIndex,
    );
    const casualLeaveUsed = monthLeaves
      .filter(
        (leave) =>
          leave.status === "approved" && isCasualLeaveType(leave.leaveType),
      )
      .reduce(
        (total, leave) =>
          total + getLeaveDaysInMonth(leave, yearNum, monthIndex).length,
        0,
      );
    const casualLeavePending = monthLeaves.filter(
      (leave) =>
        leave.status === "pending" && isCasualLeaveType(leave.leaveType),
    ).length;

    const calendar = {};
    let presentCount = 0;
    let absentCount = 0;
    let halfDayCount = 0;
    let leavesCount = 0;
    let paidCasualLeaveDays = 0;
    let weekendsCount = 0;
    let workingDaysCount = 0;

    const today = new Date();
    const isCurrentMonth =
      today.getFullYear() === yearNum && today.getMonth() === monthIndex;
    const currentDay = today.getDate();

    for (let day = 1; day <= daysInMonth; day++) {
      const dateObj = new Date(yearNum, monthIndex, day);
      const isSunday = dateObj.getDay() === 0;
      const record = attendanceMap.get(day);

      if (isSunday) {
        weekendsCount++;
        calendar[day] = {
          status: "Weekend",
          inTime: "-",
          outTime: "-",
          hours: "-",
        };
      } else {
        workingDaysCount++;

        if (record) {
          const totalHoursNum = record.totalHours
            ? parseFloat(record.totalHours)
            : 0;

          let status = "Present";
          if (totalHoursNum > 0 && totalHoursNum < 5) {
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
    }

    const perDayRate = daysInMonth > 0 ? baseSalary / daysInMonth : 0;
    const unpaidLeaveDays = leavesCount - paidCasualLeaveDays;
    const unpaidDays =
      absentCount + halfDayCount * 0.5 + unpaidLeaveDays;
    const deduction = Math.round(unpaidDays * perDayRate);
    const totalEarnedSalary = Math.max(0, Math.round(baseSalary - deduction));
    const payableDays = Math.max(0, daysInMonth - unpaidDays);

    const nameParts = (user.name || "E").trim().split(" ");
    const avatar =
      nameParts.length > 1
        ? `${nameParts[0][0]}${nameParts[1][0]}`.toUpperCase()
        : nameParts[0].slice(0, 2).toUpperCase();

    res.status(200).json({
      success: true,
      data: {
        employee: {
          _id: user._id,
          id: user.employeeId || user._id.toString().slice(-6).toUpperCase(),
          name: user.name,
          role: user.role || "Employee",
          department: user.department || "General",
          avatar,
          baseSalary,
        },
        meta: {
          month: monthName,
          monthIndex,
          year: yearNum,
          daysInMonth,
          firstDayIndex,
        },
        summary: {
          workingDays: workingDaysCount,
          weekends: weekendsCount,
          present: presentCount,
          absent: absentCount,
          halfDay: halfDayCount,
          leaves: leavesCount,
          paidCasualLeaveDays,
          unpaidLeaveDays,
        },
        leaveQuota: {
          casualLeaveAllowance: 1,
          casualLeaveUsed,
          casualLeavePending,
          casualLeaveRemaining: Math.max(
            0,
            1 - casualLeaveUsed - (casualLeavePending > 0 ? 1 : 0),
          ),
          casualLeaveAvailable:
            casualLeaveUsed === 0 && casualLeavePending === 0,
        },
        salary: {
          base: baseSalary,
          perDayRate: Math.round(perDayRate),
          payableDays,
          totalEarnedSalary,
          deduction,
          paidCasualLeaveDays,
        },
        calendar,
      },
    });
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

    const yearNum = Number(year);
    if (!Number.isInteger(yearNum) || yearNum < 1900 || yearNum > 9999) {
      return res.status(400).json({
        success: false,
        message: "Invalid year provided",
      });
    }

    const yearStart = new Date(Date.UTC(yearNum, 0, 1));
    const nextYearStart = new Date(Date.UTC(yearNum + 1, 0, 1));

    const [user, salaryDoc, yearlyAttendances, yearlyLeaves] =
      await Promise.all([
      User.findById(userId)
        .select("name email role department employeeId")
        .lean(),
      Salary.findOne({ userId }).lean(),
      Attendance.find({
        userId,
        year: yearNum,
      }).lean(),
      Leave.find({
        employeeId: userId,
        startDate: { $lt: nextYearStart },
        endDate: { $gte: yearStart },
      }).lean(),
    ]);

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

    const monthlyBreakdown = MONTH_NAMES.map((mName, mIdx) => {
      const records = attendanceByMonth[mName] || [];
      const attendanceMap = new Map(records.map((record) => [record.date, record]));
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

      for (let d = 1; d <= daysInMonth; d++) {
        if (new Date(yearNum, mIdx, d).getDay() === 0) {
          weekends++;
          continue;
        }

        const record = attendanceMap.get(d);
        if (record) {
          const hours = record.totalHours ? parseFloat(record.totalHours) : 0;
          if (hours > 0 && hours < 5) {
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
          absent++;
        }
      }

      const perDayRate = daysInMonth > 0 ? baseSalary / daysInMonth : 0;
      const unpaidDays = absent + halfDay * 0.5 + unpaidLeaveDays;
      const deduction = Math.round(unpaidDays * perDayRate);
      const earnedSalary = Math.max(0, Math.round(baseSalary - deduction));
      const payableDays = Math.max(0, daysInMonth - unpaidDays);

      totalYearSalary += earnedSalary;
      totalYearPresent += present;
      totalYearAbsent += absent;
      totalYearHalfDays += halfDay;
      totalYearLeaves += leaves;
      totalYearPaidCasualLeaveDays += paidCasualLeaveDays;

      const casualLeaveUsed = yearlyLeaves
        .filter(
          (leave) =>
            leave.status === "approved" &&
            isCasualLeaveType(leave.leaveType),
        )
        .reduce(
          (total, leave) =>
            total + getLeaveDaysInMonth(leave, yearNum, mIdx).length,
          0,
        );
      const casualLeavePending = yearlyLeaves.filter(
        (leave) =>
          leave.status === "pending" &&
          isCasualLeaveType(leave.leaveType) &&
          getLeaveDaysInMonth(leave, yearNum, mIdx).length > 0,
      ).length;

      return {
        month: mName,
        monthIndex: mIdx,
        daysInMonth,
        present,
        absent,
        halfDay,
        leaves,
        paidCasualLeaveDays,
        unpaidLeaveDays,
        weekends,
        payableDays,
        earnedSalary,
        deduction,
        leaveQuota: {
          casualLeaveAllowance: 1,
          casualLeaveUsed,
          casualLeavePending,
          casualLeaveRemaining: Math.max(
            0,
            1 - casualLeaveUsed - (casualLeavePending > 0 ? 1 : 0),
          ),
          casualLeaveAvailable:
            casualLeaveUsed === 0 && casualLeavePending === 0,
        },
      };
    });

    const nameParts = (user.name || "E").trim().split(" ");
    const avatar =
      nameParts.length > 1
        ? `${nameParts[0][0]}${nameParts[1][0]}`.toUpperCase()
        : nameParts[0].slice(0, 2).toUpperCase();

    res.status(200).json({
      success: true,
      data: {
        employee: {
          _id: user._id,
          id: user.employeeId || user._id.toString().slice(-6).toUpperCase(),
          name: user.name,
          role: user.role || "Employee",
          department: user.department || "General",
          avatar,
          baseSalary,
        },
        year: yearNum,
        yearSummary: {
          totalYearSalary,
          totalYearPresent,
          totalYearAbsent,
          totalYearHalfDays,
          totalYearLeaves,
          totalYearPaidCasualLeaveDays,
        },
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
};
