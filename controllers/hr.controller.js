const User = require("../models/user.model");
const Leave = require("../models/leave.model");

const getHrDashboard = async (req, res) => {
  try {
    const hr = await User.findById(req.user.userId).select("-password");
    const employees = await User.find({ role: "employee" }).select("-password");
    const pendingLeaves = await Leave.countDocuments({ status: "pending" });

    res.status(200).json({
      success: true,
      profile: hr,
      employees,
      stats: {
        totalEmployees: employees.length,
        pendingLeaves,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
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

module.exports = {
  getHrDashboard,
  getHrProfile,
  getAllEmployeeLeaves,
  updateLeaveStatus,
};
