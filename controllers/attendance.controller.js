const Attendance = require("../models/attendance.model");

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
  const dateNum = Number(
    date.toLocaleDateString("en-US", { timeZone, day: "numeric" }),
  );
  const year = Number(
    date.toLocaleDateString("en-US", { timeZone, year: "numeric" }),
  );
  const fullDateString = `${day}, ${month} ${dateNum}, ${year}`;

  return { time, day, date: dateNum, month, year, fullDateString };
};

const punchIn = async (req, res) => {
  try {
    const userId = req.user.userId || req.user._id || req.user.id;
    const now = new Date();
    const { time, day, date, month, year, fullDateString } = getISTDetails(now);

    const alreadyPunchedIn = await Attendance.findOne({
      userId,
      date,
      month,
      year,
    });

    if (alreadyPunchedIn) {
      return res.status(400).json({
        success: false,
        message: "You have already punched in for today",
        data: alreadyPunchedIn,
      });
    }

    const attendance = await Attendance.create({
      userId,
      punchInTime: now,
      time,
      day,
      date,
      month,
      year,
      fullDateString,
      status: "punched-in",
    });

    res.status(201).json({
      success: true,
      message: "Punch in successful",
      data: attendance,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const punchOut = async (req, res) => {
  try {
    const userId = req.user.userId || req.user._id || req.user.id;

    const attendance = await Attendance.findOne({
      userId,
      status: "punched-in",
    }).sort({ createdAt: -1 });

    if (!attendance) {
      return res.status(400).json({
        success: false,
        message: "No active punch in found to punch out",
      });
    }

    const now = new Date();
    const { time: punchOutFormattedTime } = getISTDetails(now);

    const diffInMs = now - new Date(attendance.punchInTime);
    const totalHours = (diffInMs / (1000 * 60 * 60)).toFixed(2);

    attendance.punchOutTime = now;
    attendance.punchOutFormattedTime = punchOutFormattedTime;
    attendance.totalHours = `${totalHours} hrs`;
    attendance.status = "punched-out";

    await attendance.save();

    res.status(200).json({
      success: true,
      message: "Punch out successful",
      data: attendance,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getTodayAttendance = async (req, res) => {
  try {
    const userId = req.user.userId || req.user._id || req.user.id;
    const now = new Date();
    const { date, month, year } = getISTDetails(now);

    const attendance = await Attendance.findOne({
      userId,
      date,
      month,
      year,
    });

    res.status(200).json({
      success: true,
      data: attendance || null,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getAttendanceRecords = async (req, res) => {
  try {
    const requesterRole = req.user.role;

    if (!["admin", "hr", "trainer"].includes(requesterRole)) {
      return res.status(403).json({
        success: false,
        message: "Access denied. Only Admin, HR, and Trainer are permitted.",
      });
    }

    const { view = "daily", date, month, year, role, department } = req.query;
    const now = new Date();
    const currentIST = getISTDetails(now);

    const targetMonth = month || currentIST.month;
    const targetYear = year ? Number(year) : currentIST.year;
    const targetDate = date ? Number(date) : currentIST.date;

    let filter = {};

    if (view === "daily") {
      filter.date = targetDate;
      filter.month = targetMonth;
      filter.year = targetYear;
    } else if (view === "weekly") {
      const pastSevenDays = new Date(now);
      pastSevenDays.setDate(now.getDate() - 7);
      filter.createdAt = { $gte: pastSevenDays, $lte: now };
    } else if (view === "monthly") {
      filter.month = targetMonth;
      filter.year = targetYear;
    }

    let records = await Attendance.find(filter)
      .populate(
        "userId",
        "name email role designation department phone profilePhoto",
      )
      .sort({ createdAt: -1 });

    records = records.filter((item) => item.userId);

    if (role) {
      records = records.filter((item) => item.userId.role === role);
    }

    if (department) {
      records = records.filter((item) => item.userId.department === department);
    }

    res.status(200).json({
      success: true,
      count: records.length,
      view,
      data: records,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

module.exports = {
  punchIn,
  punchOut,
  getTodayAttendance,
  getAttendanceRecords,
};
