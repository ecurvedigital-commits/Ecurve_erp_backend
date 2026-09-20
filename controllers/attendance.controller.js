const Attendance = require("../models/attendance.model");

const punchIn = async (req, res) => {
  try {
    const userId = req.user.userId || req.user._id || req.user.id;
    const now = new Date();

    const year = now.getFullYear();
    const date = now.getDate();

    const monthNames = [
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

    const dayNames = [
      "Sunday",
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
    ];

    const month = monthNames[now.getMonth()];
    const day = dayNames[now.getDay()];

    const time = now.toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    });

    const fullDateString = `${day}, ${month} ${date}, ${year}`;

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

    const punchOutFormattedTime = now.toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    });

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

    const attendance = await Attendance.findOne({
      userId,
      date: now.getDate(),
      month: [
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
      ][now.getMonth()],
      year: now.getFullYear(),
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

module.exports = {
  punchIn,
  punchOut,
  getTodayAttendance,
};
