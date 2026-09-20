const User = require("../models/user.model");
const Announcement = require("../models/announcement.model");

// 1. HR ke liye: Sabhi Employees ki list lana (Dropdown/Select ke liye)
const getEmployeeListForAnnouncement = async (req, res) => {
  try {
    const employees = await User.find({ role: "employee" })
      .select("_id name email designation department profilePhoto")
      .sort({ name: 1 });

    res.status(200).json({
      success: true,
      total: employees.length,
      employees,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

// 2. HR kisi specific Employee ko select karke message bheje
const sendDirectAnnouncement = async (req, res) => {
  try {
    const { employeeId, priority, title, message } = req.body;

    if (!employeeId || !title || !message) {
      return res.status(400).json({
        success: false,
        message: "employeeId, title, and message are required",
      });
    }

    const employee = await User.findOne({ _id: employeeId, role: "employee" });
    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Selected employee not found",
      });
    }

    const directMsg = await Announcement.create({
      targetAudience: "individual",
      recipientId: employeeId,
      priority: priority ? priority.toLowerCase() : "normal",
      title,
      message,
      createdBy: req.user.userId,
      creatorRole: req.user.role,
    });

    const populatedMsg = await Announcement.findById(directMsg._id)
      .populate("recipientId", "name email designation department")
      .populate("createdBy", "name email role profilePhoto");

    res.status(201).json({
      success: true,
      message: `Announcement sent successfully to ${employee.name}`,
      data: populatedMsg,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

// 3. User feed me group announcements ke sath personal messages bhi show karne ke liye
const getAnnouncementsForUser = async (req, res) => {
  try {
    const userId = req.user.userId;
    const userRole = req.user.role;

    let filter = {};
    if (userRole === "admin") {
      filter = {};
    } else {
      filter = {
        $or: [
          { targetAudience: "all" },
          { targetAudience: userRole },
          { targetAudience: "individual", recipientId: userId },
        ],
      };
    }

    const announcements = await Announcement.find(filter)
      .populate("createdBy", "name email role profilePhoto")
      .populate("recipientId", "name email")
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      total: announcements.length,
      data: announcements,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

module.exports = {
  getEmployeeListForAnnouncement,
  sendDirectAnnouncement,
  getAnnouncementsForUser,
};
