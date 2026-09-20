const User = require("../models/user.model");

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
      message: "Server error",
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
      message: "Server error",
    });
  }
};

module.exports = {
  getEmployeeDashboard,
  getEmployeeProfile,
};
