const Task = require("../models/task.model");
const User = require("../models/user.model");

const assignTask = async (req, res) => {
  try {
    const {
      projectName,
      trainerId,
      title,
      category,
      priority,
      dueDate,
      instructions,
    } = req.body;

    if (!projectName || !trainerId || !title || !dueDate || !instructions) {
      return res.status(400).json({
        success: false,
        message:
          "Project name, trainer, title, due date, and instructions are required",
      });
    }

    const trainer = await User.findById(trainerId);
    if (!trainer || trainer.role !== "trainer") {
      return res.status(404).json({
        success: false,
        message: "Trainer not found",
      });
    }

    const newTask = await Task.create({
      projectName,
      trainerId,
      title,
      category: category || "Client Revision",
      priority: priority || "Medium",
      dueDate,
      instructions,
      assignedBy: req.user.userId,
    });

    const populatedTask = await Task.findById(newTask._id)
      .populate("trainerId", "name email designation department profilePhoto")
      .populate("assignedBy", "name email role");

    res.status(201).json({
      success: true,
      message: "Task assigned successfully to trainer",
      data: populatedTask,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getAllTasks = async (req, res) => {
  try {
    const tasks = await Task.find()
      .populate("trainerId", "name email designation department")
      .populate("assignedBy", "name email role")
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      count: tasks.length,
      data: tasks,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getTrainerTasks = async (req, res) => {
  try {
    const trainerId = req.user.userId;

    const tasks = await Task.find({ trainerId })
      .populate("assignedBy", "name email role")
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      count: tasks.length,
      data: tasks,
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

    const validStatuses = [
      "Pending",
      "In Progress",
      "Under Review",
      "Completed",
    ];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid status value",
      });
    }

    const task = await Task.findById(taskId);
    if (!task) {
      return res.status(404).json({
        success: false,
        message: "Task not found",
      });
    }

    task.status = status;
    await task.save();

    res.status(200).json({
      success: true,
      message: "Task status updated successfully",
      data: task,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

module.exports = {
  assignTask,
  getAllTasks,
  getTrainerTasks,
  updateTaskStatus,
};
