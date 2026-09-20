const Leave = require("../models/leave.model");

// HR, Trainer ya Admin sabhi leaves dekh sakte hain
const getAllEmployeeLeaves = async (req, res) => {
  try {
    const { status } = req.query;
    const filter = {};

    if (status) {
      filter.status = status.toLowerCase(); // 'pending', 'approved', 'rejected'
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

// HR, Trainer ya Admin leave ko approve/reject karenge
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
    leave.reviewedRole = req.user.role; // hr, trainer, ya admin
    leave.reviewRemarks = remarks || "";

    await leave.save();

    const updatedLeave = await Leave.findById(leaveId)
      .populate("employeeId", "name email designation department")
      .populate("reviewedBy", "name email role");

    res.status(200).json({
      success: true,
      message: `Leave request has been ${status.toUpperCase()} by ${req.user.role.toUpperCase()}`,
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
  getAllEmployeeLeaves,
  updateLeaveStatus,
};
