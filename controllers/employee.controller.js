const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/user.model");
const Leave = require("../models/leave.model");

const loginEmployee = async (req, res) => {
  try {
    const { email, password } = req.body || {};

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Email and password are required",
      });
    }

    const employee = await User.findOne({ email });
    if (!employee) {
      return res.status(401).json({
        success: false,
        message: "Invalid credentials",
      });
    }

    const isMatch = await bcrypt.compare(password, employee.password);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: "Invalid credentials",
      });
    }

    if (employee.role !== "employee") {
      return res.status(403).json({
        success: false,
        message: "Access denied. Only employees can login",
      });
    }

    const token = jwt.sign(
      { userId: employee._id, role: employee.role },
      process.env.JWT_SECRET || "fallback_secret_key",
      { expiresIn: "7d" },
    );

    res.status(200).json({
      success: true,
      message: "Login successful",
      token,
      employee: {
        id: employee._id,
        name: employee.name,
        email: employee.email,
        role: employee.role,
        designation: employee.designation,
        department: employee.department,
        profilePhoto: employee.profilePhoto,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getEmployeeDashboard = async (req, res) => {
  try {
    const employee = await User.findById(req.user.userId).select("-password");

    res.status(200).json({
      success: true,
      profile: employee,
      message: "Welcome to Employee dashboard",
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getEmployeeProfile = async (req, res) => {
  try {
    const employee = await User.findById(req.user.userId).select("-password");
    res.status(200).json({
      success: true,
      data: employee,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

// 1. Employee Leave Apply Karega
const applyLeave = async (req, res) => {
  try {
    const { leaveType, startDate, endDate, reason } = req.body;

    if (!leaveType || !startDate || !endDate || !reason) {
      return res.status(400).json({
        success: false,
        message: "leaveType, startDate, endDate and reason are required",
      });
    }

    if (new Date(startDate) > new Date(endDate)) {
      return res.status(400).json({
        success: false,
        message: "startDate cannot be greater than endDate",
      });
    }

    // Default status 'pending' set hogi
    const newLeave = await Leave.create({
      employeeId: req.user.userId,
      leaveType,
      startDate,
      endDate,
      reason,
      status: "pending",
    });

    res.status(201).json({
      success: true,
      message: "Leave application submitted successfully. Status: PENDING",
      leave: newLeave,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

// 2. Employee apni applied leaves aur unka status dekhega
const getMyLeaves = async (req, res) => {
  try {
    const leaves = await Leave.find({ employeeId: req.user.userId })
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

module.exports = {
  loginEmployee,
  getEmployeeDashboard,
  getEmployeeProfile,
  applyLeave,
  getMyLeaves,
};
