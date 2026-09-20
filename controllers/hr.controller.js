const User = require("../models/user.model");

const getHrDashboard = async (req, res) => {
  try {
    const hr = await User.findById(req.user.userId).select("-password");
    const employees = await User.find({ role: "employee" }).select("-password");

    res.status(200).json({
      success: true,
      profile: hr,
      employees,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};

const getHrProfile = async (req, res) => {
  try {
    const hr = await User.findById(req.user.userId).select("-password");
    res.status(200).json({
      success: true,
      data: hr,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};

module.exports = {
  getHrDashboard,
  getHrProfile,
};
