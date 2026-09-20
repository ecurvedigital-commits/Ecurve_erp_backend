const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/user.model");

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

module.exports = {
  loginEmployee,
  getEmployeeDashboard,
  getEmployeeProfile,
};
