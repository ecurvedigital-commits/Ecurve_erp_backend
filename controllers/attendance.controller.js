const Attendance = require("../models/attendance.model");
const Leave = require("../models/leave.model");
const { uploadToCloudinary } = require("../config/cloudinary");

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

const getISTDetails = (date = new Date()) => {
  const timeZone = "Asia/Kolkata";
  const time = date.toLocaleTimeString("en-US", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });
  const day = date.toLocaleDateString("en-US", { timeZone, weekday: "long" });
  const month = date.toLocaleDateString("en-US", { timeZone, month: "long" });
  const monthNumber = Number(
    date.toLocaleDateString("en-US", { timeZone, month: "numeric" }),
  );
  const dateNum = Number(
    date.toLocaleDateString("en-US", { timeZone, day: "numeric" }),
  );
  const year = Number(
    date.toLocaleDateString("en-US", { timeZone, year: "numeric" }),
  );
  const fullDateString = `${day}, ${month} ${dateNum}, ${year}`;
  return {
    time,
    day,
    date: dateNum,
    month,
    monthNumber,
    year,
    fullDateString,
  };
};

const punchIn = async (req, res) => {
  try {
    if (!req.file)
      return res
        .status(400)
        .json({ success: false, message: "Punch-in image is required" });
    const userId = req.user.userId || req.user._id || req.user.id;
    const imageUrl = await uploadToCloudinary(req.file.buffer);
    const now = new Date();
    const { time, day, date, month, year, fullDateString } = getISTDetails(now);

    const alreadyPunchedIn = await Attendance.findOne({
      userId,
      date,
      month,
      year,
    });
    if (alreadyPunchedIn)
      return res
        .status(400)
        .json({ success: false, message: "Already punched in today" });

    const attendance = await Attendance.create({
      userId,
      punchInTime: now,
      punchInImage: imageUrl,
      time,
      day,
      date,
      month,
      year,
      fullDateString,
      status: "punched-in",
    });

    res
      .status(201)
      .json({
        success: true,
        message: "Punch in successful",
        data: attendance,
      });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

const punchOut = async (req, res) => {
  try {
    if (!req.file)
      return res
        .status(400)
        .json({ success: false, message: "Punch-out image is required" });
    const userId = req.user.userId || req.user._id || req.user.id;
    const attendance = await Attendance.findOne({
      userId,
      status: "punched-in",
    }).sort({ createdAt: -1 });

    if (!attendance)
      return res
        .status(400)
        .json({ success: false, message: "No active punch-in found" });

    const imageUrl = await uploadToCloudinary(req.file.buffer);
    const now = new Date();
    const { time: punchOutFormattedTime } = getISTDetails(now);
    const totalHours = (
      (now - new Date(attendance.punchInTime)) /
      (1000 * 60 * 60)
    ).toFixed(2);

    attendance.punchOutTime = now;
    attendance.punchOutImage = imageUrl;
    attendance.punchOutFormattedTime = punchOutFormattedTime;
    attendance.totalHours = `${totalHours} hrs`;
    attendance.status = "punched-out";

    await attendance.save();
    res
      .status(200)
      .json({
        success: true,
        message: "Punch out successful",
        data: attendance,
      });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

const getTodayAttendance = async (req, res) => {
  try {
    const userId = req.user.userId || req.user._id || req.user.id;
    const { date, month, monthNumber, year, day, fullDateString } =
      getISTDetails();
    const attendance = await Attendance.findOne({ userId, date, month, year });
    if (attendance) {
      return res.status(200).json({ success: true, data: attendance });
    }

    const attendanceDate = new Date(Date.UTC(year, monthNumber - 1, date));
    const approvedLeave = await Leave.findOne({
      employeeId: userId,
      status: "approved",
      startDate: { $lte: attendanceDate },
      endDate: { $gte: attendanceDate },
    }).populate("reviewedBy", "name email role");

    if (!approvedLeave) {
      return res.status(200).json({ success: true, data: null });
    }

    return res.status(200).json({
      success: true,
      data: {
        _id: approvedLeave._id,
        userId,
        status: "approved",
        recordType: "leave",
        leaveId: approvedLeave._id,
        leaveType: approvedLeave.leaveType,
        reason: approvedLeave.reason,
        startDate: approvedLeave.startDate,
        endDate: approvedLeave.endDate,
        reviewedBy: approvedLeave.reviewedBy,
        reviewedRole: approvedLeave.reviewedRole,
        reviewRemarks: approvedLeave.reviewRemarks,
        day,
        date,
        month,
        year,
        fullDateString,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

const getMyAttendanceRecords = async (req, res) => {
  try {
    const view = req.query.view || "monthly";
    if (!["daily", "monthly"].includes(view)) {
      return res.status(400).json({
        success: false,
        message: "view must be daily or monthly",
      });
    }

    const current = getISTDetails();
    const requestedMonth = req.query.month || current.month;
    const monthIndex = MONTH_NAMES.findIndex(
      (monthName) => monthName.toLowerCase() === String(requestedMonth).toLowerCase(),
    );
    const selectedYear =
      req.query.year === undefined ? current.year : Number(req.query.year);
    if (
      monthIndex < 0 ||
      !Number.isInteger(selectedYear) ||
      selectedYear < 1900 ||
      selectedYear > 9999
    ) {
      return res.status(400).json({
        success: false,
        message: "month must be a month name and year must be valid",
      });
    }

    const month = MONTH_NAMES[monthIndex];
    const daysInMonth = new Date(selectedYear, monthIndex + 1, 0).getDate();
    const selectedDate =
      req.query.date === undefined ? current.date : Number(req.query.date);
    if (
      view === "daily" &&
      (!Number.isInteger(selectedDate) ||
        selectedDate < 1 ||
        selectedDate > daysInMonth)
    ) {
      return res.status(400).json({
        success: false,
        message: "date must be a valid day number for the selected month",
      });
    }

    const userId = req.user.userId;
    const filter = { userId, month, year: selectedYear };
    if (view === "daily") {
      filter.date = selectedDate;
    }

    const periodStart =
      view === "monthly"
        ? new Date(Date.UTC(selectedYear, monthIndex, 1))
        : new Date(Date.UTC(selectedYear, monthIndex, selectedDate));
    const periodEnd =
      view === "monthly"
        ? new Date(Date.UTC(selectedYear, monthIndex, daysInMonth))
        : periodStart;

    const [attendanceRecords, approvedLeaves] = await Promise.all([
      Attendance.find(filter).sort({ date: 1 }).lean(),
      Leave.find({
        employeeId: userId,
        status: "approved",
        startDate: { $lte: periodEnd },
        endDate: { $gte: periodStart },
      })
        .populate("reviewedBy", "name email role")
        .lean(),
    ]);

    const attendanceDays = new Set(
      attendanceRecords.map((record) => record.date),
    );
    const records = attendanceRecords.map((record) => ({
      ...record,
      recordType: "attendance",
    }));

    for (const leave of approvedLeaves) {
      const leaveStart = new Date(leave.startDate);
      const leaveEnd = new Date(leave.endDate);
      const firstDay = new Date(
        Math.max(
          Date.UTC(
            leaveStart.getUTCFullYear(),
            leaveStart.getUTCMonth(),
            leaveStart.getUTCDate(),
          ),
          periodStart.getTime(),
        ),
      );
      const lastDay = new Date(
        Math.min(
          Date.UTC(
            leaveEnd.getUTCFullYear(),
            leaveEnd.getUTCMonth(),
            leaveEnd.getUTCDate(),
          ),
          periodEnd.getTime(),
        ),
      );

      for (
        let timestamp = firstDay.getTime();
        timestamp <= lastDay.getTime();
        timestamp += 24 * 60 * 60 * 1000
      ) {
        const dayDetails = getISTDetails(new Date(timestamp + 12 * 60 * 60 * 1000));
        if (attendanceDays.has(dayDetails.date)) {
          continue;
        }

        attendanceDays.add(dayDetails.date);
        records.push({
          _id: `leave-${leave._id}-${selectedYear}-${monthIndex + 1}-${dayDetails.date}`,
          userId,
          status: "approved",
          recordType: "leave",
          leaveId: leave._id,
          leaveType: leave.leaveType,
          reason: leave.reason,
          startDate: leave.startDate,
          endDate: leave.endDate,
          reviewedBy: leave.reviewedBy,
          reviewRemarks: leave.reviewRemarks,
          day: dayDetails.day,
          date: dayDetails.date,
          month,
          year: selectedYear,
          fullDateString: dayDetails.fullDateString,
        });
      }
    }

    records.sort((first, second) => first.date - second.date);
    const punchInDays = attendanceRecords.filter(
      (record) => record.punchInTime || record.time,
    ).length;
    const punchOutDays = attendanceRecords.filter(
      (record) => record.punchOutTime || record.punchOutFormattedTime,
    ).length;
    const approvedLeaveDays = records.filter(
      (record) => record.recordType === "leave",
    ).length;

    return res.status(200).json({
      success: true,
      userId,
      view,
      month,
      year: selectedYear,
      ...(view === "daily" ? { date: selectedDate } : {}),
      count: records.length,
      summary: {
        punchInDays,
        punchOutDays,
        approvedLeaveDays,
      },
      data: records,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getAttendanceRecords = async (req, res) => {
  try {
    if (!["admin", "hr", "trainer"].includes(req.user.role)) {
      return res
        .status(403)
        .json({ success: false, message: "Access denied." });
    }
    const { view = "daily", date, month, year, role, department } = req.query;
    const now = new Date();
    const current = getISTDetails(now);
    const selectedMonth = month || current.month;
    const monthNumber = MONTH_NAMES.indexOf(selectedMonth) + 1;
    const selectedYear = year ? Number(year) : current.year;
    const selectedDate = date ? Number(date) : current.date;
    const selectedDateValue = new Date(
      Date.UTC(selectedYear, monthNumber - 1, selectedDate),
    );

    if (
      !monthNumber ||
      !Number.isInteger(selectedYear) ||
      (view !== "monthly" &&
        (!Number.isInteger(selectedDate) ||
          selectedDate < 1 ||
          selectedDate > 31 ||
          selectedDateValue.getUTCMonth() !== monthNumber - 1 ||
          selectedDateValue.getUTCDate() !== selectedDate))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid attendance date, month, or year",
      });
    }

    const filter = {
      month: selectedMonth,
      year: selectedYear,
    };
    if (view !== "monthly") {
      filter.date = selectedDate;
    }

    let records = await Attendance.find(filter)
      .populate("userId", "name email role department")
      .sort({ createdAt: -1 });

    const periodStart =
      view === "monthly"
        ? new Date(Date.UTC(selectedYear, monthNumber - 1, 1))
        : new Date(Date.UTC(selectedYear, monthNumber - 1, selectedDate));
    const periodEnd =
      view === "monthly"
        ? new Date(Date.UTC(selectedYear, monthNumber, 0))
        : periodStart;
    const approvedLeaves = await Leave.find({
      status: "approved",
      startDate: { $lte: periodEnd },
      endDate: { $gte: periodStart },
    })
      .populate("employeeId", "name email role department")
      .populate("reviewedBy", "name email role");

    const attendanceKeys = new Set(
      records.map((record) => {
        const recordUserId =
          record.userId && record.userId._id
            ? record.userId._id.toString()
            : record.userId.toString();
        return `${recordUserId}-${record.year}-${record.month}-${record.date}`;
      }),
    );

    for (const leave of approvedLeaves) {
      const employee = leave.employeeId;
      if (!employee) {
        continue;
      }

      if (
        (role && employee.role !== role) ||
        (department && employee.department !== department)
      ) {
        continue;
      }

      const leaveStart = new Date(leave.startDate);
      const leaveEnd = new Date(leave.endDate);
      const firstDay = new Date(
        Math.max(leaveStart.getTime(), periodStart.getTime()),
      );
      const lastDay = new Date(
        Math.min(leaveEnd.getTime(), periodEnd.getTime()),
      );

      for (
        let dayTimestamp = firstDay.getTime();
        dayTimestamp <= lastDay.getTime();
        dayTimestamp += 24 * 60 * 60 * 1000
      ) {
        const dateDetails = getISTDetails(
          new Date(dayTimestamp + 12 * 60 * 60 * 1000),
        );
        const attendanceKey = `${employee._id}-${dateDetails.year}-${dateDetails.month}-${dateDetails.date}`;
        if (attendanceKeys.has(attendanceKey)) {
          continue;
        }

        attendanceKeys.add(attendanceKey);
        records.push({
          _id: `leave-${leave._id}-${dateDetails.year}-${dateDetails.monthNumber}-${dateDetails.date}`,
          userId: employee,
          status: "approved",
          recordType: "leave",
          leaveId: leave._id,
          leaveType: leave.leaveType,
          reason: leave.reason,
          startDate: leave.startDate,
          endDate: leave.endDate,
          reviewedBy: leave.reviewedBy,
          reviewedRole: leave.reviewedRole,
          reviewRemarks: leave.reviewRemarks,
          day: dateDetails.day,
          date: dateDetails.date,
          month: dateDetails.month,
          year: dateDetails.year,
          fullDateString: dateDetails.fullDateString,
        });
      }
    }

    if (role) records = records.filter((item) => item.userId?.role === role);
    if (department)
      records = records.filter(
        (item) => item.userId?.department === department,
      );

    res
      .status(200)
      .json({ success: true, count: records.length, data: records });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = {
  punchIn,
  punchOut,
  getTodayAttendance,
  getMyAttendanceRecords,
  getAttendanceRecords,
};
