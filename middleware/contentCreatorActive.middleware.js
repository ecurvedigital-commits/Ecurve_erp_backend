const User = require("../models/user.model");

const requireActiveContentCreator = async (req, res, next) => {
  try {
    const creator = await User.findOne({
      _id: req.user.userId,
      role: "content_creator",
    })
      .select("isActive")
      .lean();

    if (!creator) {
      return res.status(401).json({
        success: false,
        message: "Content creator account not found",
      });
    }

    if (creator.isActive === false) {
      return res.status(403).json({
        success: false,
        message: "This content creator account is inactive",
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

module.exports = requireActiveContentCreator;
