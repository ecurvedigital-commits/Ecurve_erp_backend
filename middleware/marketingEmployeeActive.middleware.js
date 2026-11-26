const User = require("../models/user.model");

const requireActiveMarketingEmployee = async (req, res, next) => {
  try {
    const employee = await User.findOne({
      _id: req.user.userId,
      role: "marketing_employee",
    })
      .select("isActive")
      .lean();

    if (!employee) {
      return res.status(401).json({
        success: false,
        message: "Marketing employee account not found",
      });
    }

    if (employee.isActive === false) {
      return res.status(403).json({
        success: false,
        message: "This marketing employee account is inactive",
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

module.exports = requireActiveMarketingEmployee;
