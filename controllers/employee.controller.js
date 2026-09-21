const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/user.model");
const Leave = require("../models/leave.model");
const Task = require("../models/task.model");
const Salary = require("../models/salary");
const { uploadToCloudinary } = require("../config/cloudinary");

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

const getMySalary = async (req, res) => {
  try {
    const salaryRecord = await Salary.findOne({ userId: req.user.userId });

    if (
      !salaryRecord ||
      salaryRecord.amount === undefined ||
      salaryRecord.amount === null
    ) {
      return res.status(200).json({
        success: true,
        hasSalary: false,
        message: "No salary found",
        data: null,
      });
    }

    const gross = Number(salaryRecord.amount);
    const epf = Math.round(gross * 0.05);
    const tax = Math.round(gross * 0.03);
    const totalDeductions = epf + tax;
    const inHand = gross - totalDeductions;

    return res.status(200).json({
      success: true,
      hasSalary: true,
      message: "Salary fetched successfully",
      data: {
        amount: gross,
        formattedAmount: `₹ ${gross.toLocaleString("en-IN")}`,
        inHand: inHand,
        formattedInHand: `₹ ${inHand.toLocaleString("en-IN")}`,
        epf: epf,
        tax: tax,
        totalDeductions: totalDeductions,
        formattedDeductions: `₹ ${totalDeductions.toLocaleString("en-IN")}`,
        updatedAt: salaryRecord.updatedAt,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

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

const uploadTask = async (req, res) => {
  try {
    const { projectName, title, description, category, priority, dueDate } =
      req.body;

    if (!projectName || !title || !description) {
      return res.status(400).json({
        success: false,
        message: "projectName, title, and description are required",
      });
    }

    let imageUrl = null;
    if (req.file) {
      imageUrl = await uploadToCloudinary(req.file.buffer);
    }

    const task = await Task.create({
      projectName,
      title,
      description,
      employeeId: req.user.userId,
      assignedBy: req.user.userId,
      category: category || "Other",
      priority: priority || "Medium",
      dueDate: dueDate || null,
      imageUrl,
    });

    res.status(201).json({
      success: true,
      message: "Task uploaded successfully",
      task,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getMyTasks = async (req, res) => {
  try {
    const tasks = await Task.find({ employeeId: req.user.userId }).sort({
      createdAt: -1,
    });

    res.status(200).json({
      success: true,
      total: tasks.length,
      tasks,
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
  getMySalary,
  applyLeave,
  getMyLeaves,
  uploadTask,
  getMyTasks,
};
