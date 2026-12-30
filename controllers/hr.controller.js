const User = require("../models/user.model");
const Leave = require("../models/leave.model");
const Attendance = require("../models/attendance.model");
const ActiveClient = require("../models/activeClient.model");
const { uploadToCloudinary } = require("../config/cloudinary");
const { blockPunchOutWithoutWork } = require("../utils/dailyWork");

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

const hrPunchIn = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        dashboard: "failed",
        message: "Selfie image is required for punch-in",
      });
    }

    const userId = req.user.userId || req.user._id || req.user.id;
    const now = new Date();
    const { time, day, date, month, year, fullDateString } = getISTDetails(now);

    const alreadyPunched = await Attendance.findOne({
      userId,
      date,
      month,
      year,
    });

    if (alreadyPunched) {
      return res.status(200).json({
        success: true,
        dashboard: "success",
        message: "Already punched in today",
        data: alreadyPunched,
      });
    }

    const imageUrl = await uploadToCloudinary(req.file.buffer);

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

    res.status(201).json({
      success: true,
      dashboard: "success",
      message: "Punch in successful",
      data: attendance,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      dashboard: "failed",
      message: error.message || "Server error",
    });
  }
};

const hrPunchOut = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "Selfie image is required for punch-out",
      });
    }

    const userId = req.user.userId || req.user._id || req.user.id;
    const attendance = await Attendance.findOne({
      userId,
      status: "punched-in",
      punchInTime: { $ne: null },
    }).sort({ punchInTime: -1 });

    if (!attendance) {
      return res.status(400).json({
        success: false,
        message: "No active punch-in record found to punch out",
      });
    }

    if (await blockPunchOutWithoutWork(req, res, attendance)) return;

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

const getHrTodayAttendance = async (req, res) => {
  try {
    const userId = req.user.userId || req.user._id || req.user.id;
    const { date, month, year } = getISTDetails();
    const attendance = await Attendance.findOne({ userId, date, month, year });

    const hasPunchedIn = Boolean(
      attendance && ["punched-in", "punched-out"].includes(attendance.status),
    );

    res.status(200).json({
      success: true,
      dashboard: hasPunchedIn ? "success" : "failed",
      data: attendance || null,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      dashboard: "failed",
      message: error.message || "Server error",
    });
  }
};

const getHrDashboard = async (req, res) => {
  try {
    const userId = req.user.userId || req.user._id || req.user.id;
    const { date, month, year } = getISTDetails();

    const todayAttendance = await Attendance.findOne({
      userId,
      date,
      month,
      year,
    });

    if (
      !todayAttendance ||
      !["punched-in", "punched-out"].includes(todayAttendance.status)
    ) {
      return res.status(403).json({
        success: false,
        dashboard: "failed",
        message: "Punch-in required to access dashboard",
      });
    }

    const [hr, employees, pendingLeaves] = await Promise.all([
      User.findById(userId).select("-password"),
      User.find({ role: "employee" }).select("-password"),
      Leave.countDocuments({ status: "pending" }),
    ]);

    res.status(200).json({
      success: true,
      dashboard: "success",
      profile: hr,
      employees,
      todayAttendance: todayAttendance || null,
      stats: {
        totalEmployees: employees.length,
        pendingLeaves,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      dashboard: "failed",
      message: error.message || "Server error",
    });
  }
};

const getHrProfile = async (req, res) => {
  try {
    const hr = await User.findById(req.user.userId).select("-password");

    if (!hr) {
      return res.status(404).json({
        success: false,
        message: "HR profile not found",
      });
    }

    res.status(200).json({
      success: true,
      data: hr,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getAllEmployeeLeaves = async (req, res) => {
  try {
    const { status } = req.query;
    const filter = {};

    if (status) {
      filter.status = status.toLowerCase();
    }

    const leaves = await Leave.find(filter)
      .populate("employeeId", "name email designation department profilePhoto")
      .populate("reviewedBy", "name email role")
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      total: leaves.length,
      leaves,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const updateLeaveStatus = async (req, res) => {
  try {
    const { leaveId } = req.params;
    const { status, remarks } = req.body;

    if (!["approved", "rejected"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Status must be either 'approved' or 'rejected'",
      });
    }

    const leave = await Leave.findById(leaveId);
    if (!leave) {
      return res.status(404).json({
        success: false,
        message: "Leave request not found",
      });
    }

    leave.status = status;
    leave.reviewedBy = req.user.userId;
    leave.reviewedRole = req.user.role;
    leave.reviewRemarks = remarks || "";

    await leave.save();

    const updatedLeave = await Leave.findById(leaveId)
      .populate("employeeId", "name email designation department profilePhoto")
      .populate("reviewedBy", "name email role");

    res.status(200).json({
      success: true,
      message: `Leave request has been ${status}`,
      leave: updatedLeave,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getHrActiveClientsReport = async (req, res) => {
  try {
    const projects = await ActiveClient.find()
      .populate(
        "tasks.assignee",
        "name email department designation profilePhoto",
      )
      .populate(
        "submissions.employeeId",
        "name email department designation profilePhoto",
      )
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      count: projects.length,
      data: projects,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

module.exports = {
  getHrDashboard,
  getHrProfile,
  getAllEmployeeLeaves,
  updateLeaveStatus,
  hrPunchIn,
  hrPunchOut,
  getHrTodayAttendance,
  getHrActiveClientsReport,
};
