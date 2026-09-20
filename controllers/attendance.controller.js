const Attendance = require("../models/attendance.model");

const getISTDetails = () => {
  const now = new Date();
  const timeZone = "Asia/Kolkata";

  const time = now.toLocaleTimeString("en-IN", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  const day = now.toLocaleDateString("en-IN", { timeZone, weekday: "long" });
  const month = now.toLocaleDateString("en-IN", { timeZone, month: "long" });
  const date = parseInt(
    now.toLocaleDateString("en-IN", { timeZone, day: "numeric" }),
    10,
  );
  const year = parseInt(
    now.toLocaleDateString("en-IN", { timeZone, year: "numeric" }),
    10,
  );
  const fullDateString = `${day}, ${month} ${date}, ${year}`;

  return { now, time, day, month, date, year, fullDateString };
};

const punchIn = async (req, res) => {
  try {
    const userId = req.user.userId;
    const { now, time, day, month, date, year, fullDateString } =
      getISTDetails();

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
    const userId = req.user.userId;
    const { now, time, date, month, year } = getISTDetails();

    const attendance = await Attendance.findOne({
      userId,
      date,
      month,
      year,
    });

    if (!attendance) {
      return res.status(400).json({
        success: false,
        message: "You have not punched in today",
      });
    }

    if (attendance.status === "punched-out") {
      return res.status(400).json({
        success: false,
        message: "You have already punched out for today",
        data: attendance,
      });
    }

    const durationMs = new Date(now) - new Date(attendance.punchInTime);
    const totalMinutes = Math.floor(durationMs / (1000 * 60));
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    const totalWorkHours = `${hours}h ${minutes}m`;

    attendance.punchOutTime = now;
    attendance.punchOutFormattedTime = time;
    attendance.totalWorkHours = totalWorkHours;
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
    const userId = req.user.userId;
    const { date, month, year } = getISTDetails();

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

module.exports = {
  punchIn,
  punchOut,
  getTodayAttendance,
};
