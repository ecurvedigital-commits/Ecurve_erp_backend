const User = require("../models/user.model");

const requireActiveEmployee = async (req, res, next) => {
  if (req.user.role !== "employee") {
    return next();
  }

  try {
    const employee = await User.findOne({
      _id: req.user.userId,
      role: "employee",
    })
      .select("isActive")
      .lean();

    if (!employee || employee.isActive === false) {
      return res.status(403).json({
        success: false,
        message: "Employee account is inactive or no longer exists",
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

module.exports = requireActiveEmployee;
