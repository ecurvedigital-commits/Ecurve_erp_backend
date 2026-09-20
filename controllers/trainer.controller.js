const User = require("../models/user.model");
const Project = require("../models/project.model");
const Task = require("../models/task.model");

const getTrainerDashboard = async (req, res) => {
  try {
    const trainerId = req.user.userId;

    const trainer = await User.findById(trainerId).select("-password");

    const [projectsCount, tasksCount, recentProjects, recentTasks] =
      await Promise.all([
        Project.countDocuments({ trainerId }),
        Task.countDocuments({
          $or: [{ assignedTo: trainerId }, { trainerId: trainerId }],
        }),
        Project.find({ trainerId })
          .populate("assignedBy", "name email role")
          .sort({ createdAt: -1 })
          .limit(5),
        Task.find({
          $or: [{ assignedTo: trainerId }, { trainerId: trainerId }],
        })
          .populate("assignedBy", "name email role")
          .sort({ createdAt: -1 })
          .limit(5),
      ]);

    res.status(200).json({
      success: true,
      message: "Welcome to Trainer dashboard",
      profile: trainer,
      stats: {
        totalAssignedProjects: projectsCount,
        totalAssignedTasks: tasksCount,
      },
      recentProjects,
      recentTasks,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getTrainerProfile = async (req, res) => {
  try {
    const trainer = await User.findById(req.user.userId).select("-password");

    if (!trainer) {
      return res.status(404).json({
        success: false,
        message: "Trainer profile not found",
      });
    }

    res.status(200).json({
      success: true,
      data: trainer,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getTrainerProjects = async (req, res) => {
  try {
    const trainerId = req.user.userId;

    const projects = await Project.find({ trainerId })
      .populate("assignedBy", "name email role")
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      total: projects.length,
      projects,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getTrainerDailyTasks = async (req, res) => {
  try {
    const trainerId = req.user.userId;

    const tasks = await Task.find({
      $or: [{ assignedTo: trainerId }, { trainerId: trainerId }],
    })
      .populate("assignedBy", "name email role")
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      total: tasks.length,
      tasks,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const updateTaskStatus = async (req, res) => {
  try {
    const { taskId } = req.params;
    const { status } = req.body;

    const validStatuses = ["pending", "in-progress", "completed"];
    if (!status || !validStatuses.includes(status.toLowerCase())) {
      return res.status(400).json({
        success: false,
        message: "Valid status is required (pending, in-progress, completed)",
      });
    }

    const task = await Task.findOne({
      _id: taskId,
      $or: [{ assignedTo: req.user.userId }, { trainerId: req.user.userId }],
    });

    if (!task) {
      return res.status(404).json({
        success: false,
        message: "Task not found or not assigned to you",
      });
    }

    task.status = status.toLowerCase();
    await task.save();

    res.status(200).json({
      success: true,
      message: `Task status updated to ${status}`,
      task,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

module.exports = {
  getTrainerDashboard,
  getTrainerProfile,
  getTrainerProjects,
  getTrainerDailyTasks,
  updateTaskStatus,
};
