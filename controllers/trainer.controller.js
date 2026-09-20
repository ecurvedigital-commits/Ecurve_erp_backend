const User = require("../models/user.model");

const getTrainerDashboard = async (req, res) => {
  try {
    const trainer = await User.findById(req.user.userId).select("-password");

    res.status(200).json({
      success: true,
      profile: trainer,
      message: "Welcome to Trainer dashboard",
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};

const getTrainerProfile = async (req, res) => {
  try {
    const trainer = await User.findById(req.user.userId).select("-password");
    res.status(200).json({
      success: true,
      data: trainer,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};

module.exports = {
  getTrainerDashboard,
  getTrainerProfile,
};
