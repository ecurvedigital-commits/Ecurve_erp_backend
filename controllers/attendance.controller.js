const Attendance = require("../models/attendance.model");
const { uploadToCloudinary } = require("../config/cloudinary");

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
    const { date, month, year } = getISTDetails();
    const attendance = await Attendance.findOne({ userId, date, month, year });
    res.status(200).json({ success: true, data: attendance || null });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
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
    let filter = {
      date: date ? Number(date) : current.date,
      month: month || current.month,
      year: year ? Number(year) : current.year,
    };
    if (view === "monthly") delete filter.date;

    let records = await Attendance.find(filter)
      .populate("userId", "name email role department")
      .sort({ createdAt: -1 });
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
  getAttendanceRecords,
};
