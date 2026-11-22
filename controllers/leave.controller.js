const Leave = require("../models/leave.model");
const User = require("../models/user.model");
const mongoose = require("mongoose");
const {
  getCasualLeaveQuota,
  isCasualLeaveType,
} = require("../utils/casualLeaveQuota");

const getCurrentMonth = () => {
  const dateParts = {};
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());

  for (const part of parts) {
    if (part.type !== "literal") {
      dateParts[part.type] = part.value;
    }
  }

  return `${dateParts.year}-${dateParts.month}`;
};

const getDaysInMonth = (leave, monthStart, nextMonthStart) => {
  const leaveStart = new Date(leave.startDate);
  const leaveEnd = new Date(leave.endDate);
  const leaveStartDay = Date.UTC(
    leaveStart.getUTCFullYear(),
    leaveStart.getUTCMonth(),
    leaveStart.getUTCDate(),
  );
  const leaveEndDay = Date.UTC(
    leaveEnd.getUTCFullYear(),
    leaveEnd.getUTCMonth(),
    leaveEnd.getUTCDate(),
  );
  const from = Math.max(leaveStartDay, monthStart.getTime());
  const to = Math.min(
    leaveEndDay,
    nextMonthStart.getTime() - 24 * 60 * 60 * 1000,
  );

  return Math.max(0, Math.floor((to - from) / (24 * 60 * 60 * 1000)) + 1);
};

const getLeaveEmployees = async (req, res) => {
  try {
    const employees = await User.find({ role: "employee" })
      .select("_id name email designation department profilePhoto")
      .sort({ name: 1 });

    return res.status(200).json({
      success: true,
      total: employees.length,
      employees,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getEmployeeMonthlyLeaveSummary = async (req, res) => {
  try {
    const { employeeId } = req.query;
    const month = req.query.month || getCurrentMonth();

    if (!mongoose.isValidObjectId(employeeId)) {
      return res.status(400).json({
        success: false,
        message: "A valid employeeId is required",
      });
    }

    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      return res.status(400).json({
        success: false,
        message: "month must be in YYYY-MM format",
      });
    }

    const employee = await User.findOne({
      _id: employeeId,
      role: "employee",
    }).select("_id name email designation department profilePhoto");

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found",
      });
    }

    const [year, monthNumber] = month.split("-").map(Number);
    const monthStart = new Date(Date.UTC(year, monthNumber - 1, 1));
    const nextMonthStart = new Date(Date.UTC(year, monthNumber, 1));
    const leaves = await Leave.find({
      employeeId,
      startDate: { $lt: nextMonthStart },
      endDate: { $gte: monthStart },
    })
      .populate("reviewedBy", "name email role")
      .sort({ startDate: -1 });

    const summary = {
      totalRequests: leaves.length,
      totalDays: 0,
      approvedRequests: 0,
      approvedDays: 0,
      rejectedRequests: 0,
      rejectedDays: 0,
      pendingRequests: 0,
      pendingDays: 0,
    };

    const monthlyLeaves = leaves.map((leave) => {
      const daysInMonth = getDaysInMonth(leave, monthStart, nextMonthStart);
      summary.totalDays += daysInMonth;

      const status = `${leave.status}Requests`;
      const days = `${leave.status}Days`;
      if (
        Object.prototype.hasOwnProperty.call(summary, status) &&
        Object.prototype.hasOwnProperty.call(summary, days)
      ) {
        summary[status] += 1;
        summary[days] += daysInMonth;
      }

      return {
        ...leave.toObject(),
        daysInMonth,
      };
    });

    return res.status(200).json({
      success: true,
      month,
      employee,
      summary,
      leaves: monthlyLeaves,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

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

    if (
      !mongoose.isValidObjectId(leaveId) ||
      !["approved", "rejected"].includes(status)
    ) {
      return res.status(400).json({
        success: false,
        message:
          "A valid leaveId and status ('approved' or 'rejected') are required",
      });
    }

    const leave = await Leave.findById(leaveId);
    if (!leave) {
      return res.status(404).json({
        success: false,
        message: "Leave request not found",
      });
    }

    if (status === "approved" && isCasualLeaveType(leave.leaveType)) {
      if (leave.startDate.toISOString().slice(0, 10) !==
        leave.endDate.toISOString().slice(0, 10)) {
        return res.status(409).json({
          success: false,
          message: "Each Casual Leave request must be for one day",
        });
      }

      const startDate = new Date(leave.startDate);
      const nextMonthStart = new Date(
        Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth() + 1, 1),
      );
      const [employee, casualLeaveHistory] = await Promise.all([
        User.findById(leave.employeeId).select("createdAt").lean(),
        Leave.find({
          _id: { $ne: leave._id },
          employeeId: leave.employeeId,
          startDate: { $lt: nextMonthStart },
        }).lean(),
      ]);
      const leaveQuota = getCasualLeaveQuota(
        casualLeaveHistory,
        startDate.getUTCFullYear(),
        startDate.getUTCMonth(),
        employee?.createdAt,
      );

      if (leaveQuota.casualLeaveRemaining < 1) {
        return res.status(409).json({
          success: false,
          message: "Employee has no Casual Leave balance for this month",
          leaveQuota,
        });
      }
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
  getLeaveEmployees,
  getEmployeeMonthlyLeaveSummary,
  getAllEmployeeLeaves,
  updateLeaveStatus,
};
