const User = require("../models/user.model");

const requireActiveMeetingCoordinator = async (req, res, next) => {
  try {
    const coordinator = await User.findOne({
      _id: req.user.userId,
      role: "meeting_coordinator",
    })
      .select("isActive")
      .lean();

    if (!coordinator) {
      return res.status(401).json({
        success: false,
        message: "Meeting coordinator account not found",
      });
    }

    if (coordinator.isActive === false) {
      return res.status(403).json({
        success: false,
        message: "This meeting coordinator account is inactive",
      });
    }

    return next();
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

module.exports = requireActiveMeetingCoordinator;
