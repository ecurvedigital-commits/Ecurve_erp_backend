const Attendance = require("../models/attendance.model");

const getTodayDate = () => {
  return new Date().toISOString().split("T")[0];
};

const punchIn = async (req, res) => {
  try {
    const userId = req.user.userId;
    const today = getTodayDate();

    const existingAttendance = await Attendance.findOne({
      user: userId,
      date: today,
    });

    if (existingAttendance) {
      return res.status(400).json({
        success: false,
        message: "You have already punched in for today",
      });
    }

    const attendance = await Attendance.create({
      user: userId,
      date: today,
      punchIn: new Date(),
    });

    res.status(201).json({
      success: true,
      message: "Punch-in successful",
      data: attendance,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};

const punchOut = async (req, res) => {
  try {
    const userId = req.user.userId;
    const today = getTodayDate();

    const attendance = await Attendance.findOne({
      user: userId,
      date: today,
    });

    if (!attendance) {
      return res.status(400).json({
        success: false,
        message: "You have not punched in today",
      });
    }

    if (attendance.punchOut) {
      return res.status(400).json({
        success: false,
        message: "You have already punched out for today",
      });
    }

    const punchOutTime = new Date();
    const diffMs = punchOutTime - new Date(attendance.punchIn);
    const totalHours = parseFloat((diffMs / (1000 * 60 * 60)).toFixed(2));

    let status = "Half-day";
    if (totalHours >= 8) {
      status = "Present";
    }

    attendance.punchOut = punchOutTime;
    attendance.totalHours = totalHours;
    attendance.status = status;

    await attendance.save();

    res.status(200).json({
      success: true,
      message: "Punch-out successful",
      data: attendance,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};

const getMyAttendance = async (req, res) => {
  try {
    const userId = req.user.userId;
    const { type, date, month, year } = req.query;

    let query = { user: userId };

    if (type === "day") {
      const selectedDate = date || getTodayDate();
      query.date = selectedDate;
    } else if (type === "week") {
      const baseDate = date ? new Date(date) : new Date();
      const firstDay = new Date(baseDate);
      firstDay.setDate(baseDate.getDate() - baseDate.getDay());
      const lastDay = new Date(baseDate);
      lastDay.setDate(baseDate.getDate() - baseDate.getDay() + 6);

      query.date = {
        $gte: firstDay.toISOString().split("T")[0],
        $lte: lastDay.toISOString().split("T")[0],
      };
    } else if (type === "month") {
      const selectedYear = year || new Date().getFullYear();
      const selectedMonth = month
        ? String(month).padStart(2, "0")
        : String(new Date().getMonth() + 1).padStart(2, "0");

      const regex = new RegExp(`^${selectedYear}-${selectedMonth}`);
      query.date = { $regex: regex };
    }

    const records = await Attendance.find(query).sort({ date: -1 });

    res.status(200).json({
      success: true,
      count: records.length,
      data: records,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};

const getAllAttendance = async (req, res) => {
  try {
    const { type, date, month, year, userId } = req.query;

    let query = {};

    if (userId) {
      query.user = userId;
    }

    if (type === "day") {
      const selectedDate = date || getTodayDate();
      query.date = selectedDate;
    } else if (type === "week") {
      const baseDate = date ? new Date(date) : new Date();
      const firstDay = new Date(baseDate);
      firstDay.setDate(baseDate.getDate() - baseDate.getDay());
      const lastDay = new Date(baseDate);
      lastDay.setDate(baseDate.getDate() - baseDate.getDay() + 6);

      query.date = {
        $gte: firstDay.toISOString().split("T")[0],
        $lte: lastDay.toISOString().split("T")[0],
      };
    } else if (type === "month") {
      const selectedYear = year || new Date().getFullYear();
      const selectedMonth = month
        ? String(month).padStart(2, "0")
        : String(new Date().getMonth() + 1).padStart(2, "0");

      const regex = new RegExp(`^${selectedYear}-${selectedMonth}`);
      query.date = { $regex: regex };
    }

    const records = await Attendance.find(query)
      .populate("user", "name email designation department")
      .sort({ date: -1 });

    res.status(200).json({
      success: true,
      count: records.length,
      data: records,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};

module.exports = {
  punchIn,
  punchOut,
  getMyAttendance,
  getAllAttendance,
};
