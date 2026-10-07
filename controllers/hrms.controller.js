const User = require("../models/user.model");
const Attendance = require("../models/attendance.model");
const Salary = require("../models/salary.model");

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
    if (!["admin", "hr"].includes(req.user.role)) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }

    const { userId, month, year } = req.query;

    if (!userId || !month || !year) {
      return res.status(400).json({
        success: false,
        message: "userId, month and year are required",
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
    const daysInMonth = new Date(yearNum, monthIndex + 1, 0).getDate();
    const firstDayIndex = new Date(yearNum, monthIndex, 1).getDay();

    const [user, salaryDoc, attendances] = await Promise.all([
      User.findById(userId)
        .select("name email role department employeeId")
        .lean(),
      Salary.findOne({ userId }).lean(),
      Attendance.find({
        userId,
        year: yearNum,
        month: monthName,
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

    const calendar = {};
    let presentCount = 0;
    let absentCount = 0;
    let halfDayCount = 0;
    let leavesCount = 0;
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
          if (isCurrentMonth && day > currentDay) {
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
    const unpaidDays = absentCount + halfDayCount * 0.5 + leavesCount;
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
        },
        salary: {
          base: baseSalary,
          perDayRate: Math.round(perDayRate),
          payableDays,
          totalEarnedSalary,
          deduction,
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
    if (!["admin", "hr"].includes(req.user.role)) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }

    const { userId, year } = req.query;

    if (!userId || !year) {
      return res.status(400).json({
        success: false,
        message: "userId and year are required",
      });
    }

    const yearNum = Number(year);

    const [user, salaryDoc, yearlyAttendances] = await Promise.all([
      User.findById(userId)
        .select("name email role department employeeId")
        .lean(),
      Salary.findOne({ userId }).lean(),
      Attendance.find({
        userId,
        year: yearNum,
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

    let totalYearSalary = 0;
    let totalYearPresent = 0;
    let totalYearAbsent = 0;
    let totalYearHalfDays = 0;

    const monthlyBreakdown = MONTH_NAMES.map((mName, mIdx) => {
      const records = attendanceByMonth[mName] || [];
      const daysInMonth = new Date(yearNum, mIdx + 1, 0).getDate();

      let present = 0;
      let halfDay = 0;
      let weekends = 0;

      for (let d = 1; d <= daysInMonth; d++) {
        if (new Date(yearNum, mIdx, d).getDay() === 0) {
          weekends++;
        }
      }

      records.forEach((r) => {
        const hrs = r.totalHours ? parseFloat(r.totalHours) : 0;
        if (hrs > 0 && hrs < 5) {
          halfDay++;
        } else {
          present++;
        }
      });

      const absent = Math.max(0, daysInMonth - weekends - present - halfDay);
      const perDayRate = daysInMonth > 0 ? baseSalary / daysInMonth : 0;
      const unpaidDays = absent + halfDay * 0.5;
      const deduction = Math.round(unpaidDays * perDayRate);
      const earnedSalary = Math.max(0, Math.round(baseSalary - deduction));
      const payableDays = Math.max(0, daysInMonth - unpaidDays);

      totalYearSalary += earnedSalary;
      totalYearPresent += present;
      totalYearAbsent += absent;
      totalYearHalfDays += halfDay;

      return {
        month: mName,
        monthIndex: mIdx,
        daysInMonth,
        present,
        absent,
        halfDay,
        weekends,
        payableDays,
        earnedSalary,
        deduction,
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
