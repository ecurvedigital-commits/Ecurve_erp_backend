const User = require("../models/user.model");

const requireActiveLeadGenerator = async (req, res, next) => {
  try {
    const leadGenerator = await User.findOne({
      _id: req.user.userId,
      role: "lead_generator",
    })
      .select("isActive")
      .lean();

    if (!leadGenerator) {
      return res.status(401).json({
        success: false,
        message: "Lead Generator account not found",
      });
    }

    if (leadGenerator.isActive === false) {
      return res.status(403).json({
        success: false,
        message: "This Lead Generator account is inactive",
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

module.exports = requireActiveLeadGenerator;
