const mongoose = require("mongoose");
const Notification = require("../models/notification.model");

const getMyNotifications = async (req, res) => {
  try {
    const recipientId = req.user.userId;
    const expiresAfter = new Date(Date.now() - 48 * 60 * 60 * 1000);
    const filter = {
      recipientId,
      createdAt: { $gt: expiresAfter },
    };
    const [notifications, unreadCount] = await Promise.all([
      Notification.find(filter)
        .populate("senderId", "name email role profilePhoto")
        .populate("projectId", "projectName deadline status")
        .populate("clientProjectId", "clientName projectName completionPercentage")
        .populate("taskId", "title projectName dueDate status")
        .sort({ createdAt: -1 }),
      Notification.countDocuments({ ...filter, readAt: null }),
    ]);

    return res.status(200).json({
      success: true,
      total: notifications.length,
      unreadCount,
      notifications,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const markNotificationAsRead = async (req, res) => {
  try {
    const { notificationId } = req.params;
    if (!mongoose.isValidObjectId(notificationId)) {
      return res.status(400).json({
        success: false,
        message: "A valid notification ID is required",
      });
    }

    const expiresAfter = new Date(Date.now() - 48 * 60 * 60 * 1000);
    const notification = await Notification.findOneAndUpdate(
      {
        _id: notificationId,
        recipientId: req.user.userId,
        createdAt: { $gt: expiresAfter },
      },
      { $set: { readAt: new Date() } },
      { new: true, runValidators: true },
    )
      .populate("senderId", "name email role profilePhoto")
      .populate("projectId", "projectName deadline status")
      .populate("clientProjectId", "clientName projectName completionPercentage")
      .populate("taskId", "title projectName dueDate status");

    if (!notification) {
      return res.status(404).json({
        success: false,
        message: "Notification not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Notification marked as read",
      notification,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

module.exports = {
  getMyNotifications,
  markNotificationAsRead,
};
