const ActiveClient = require("../models/activeClient.model");
const Task = require("../models/task.model");
const User = require("../models/user.model");
const mongoose = require("mongoose");
const { uploadToCloudinary } = require("../config/cloudinary");

const createActiveClientProject = async (req, res) => {
  try {
    const { clientName, projectName, description, monthYear } = req.body;

    if (!clientName || !projectName || !monthYear) {
      return res.status(400).json({
        success: false,
        message: "Client name, project name, and month-year are required",
      });
    }

    const newProject = await ActiveClient.create({
      clientName,
      projectName,
      description,
      monthYear,
    });

    const projectData = newProject.toObject();
    delete projectData.tasks;

    res.status(201).json({
      success: true,
      message:
        "Active client project created successfully",
      data: projectData,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getAllActiveClients = async (req, res) => {
  try {
    const projects = await ActiveClient.find()
      .select("-tasks")
      .populate("submissions.employeeId", "name email department profilePhoto")
      .sort({ createdAt: -1 });
    const assignedTasks = await Task.find({
      activeClientId: { $in: projects.map((project) => project._id) },
    })
      .populate("trainerId", "name email designation profilePhoto")
      .populate("assignedBy", "name email role")
      .sort({ createdAt: -1 });

    const tasksByProject = new Map();
    for (const task of assignedTasks) {
      const projectId = task.activeClientId.toString();
      const tasks = tasksByProject.get(projectId) || [];
      tasks.push(task);
      tasksByProject.set(projectId, tasks);
    }

    res.status(200).json({
      success: true,
      data: projects.map((project) => ({
        ...project.toObject(),
        assignedTasks: tasksByProject.get(project._id.toString()) || [],
      })),
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const assignTaskToActiveClient = async (req, res) => {
  try {
    const { projectId } = req.params;
    const { title, description, deadline, cost, trainerId } = req.body;

    if (
      typeof title !== "string" ||
      !title.trim() ||
      typeof description !== "string" ||
      !description.trim() ||
      typeof deadline !== "string" ||
      !deadline.trim() ||
      cost === undefined ||
      cost === null ||
      !trainerId
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Title, description, deadline, cost, and trainerId are required",
      });
    }

    const parsedDeadline = new Date(`${deadline}T00:00:00.000Z`);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(deadline) ||
      Number.isNaN(parsedDeadline.getTime()) ||
      parsedDeadline.toISOString().slice(0, 10) !== deadline
    ) {
      return res.status(400).json({
        success: false,
        message: "Deadline must be a valid date in YYYY-MM-DD format",
      });
    }

    const taskCost =
      typeof cost === "number" ||
      (typeof cost === "string" && cost.trim() !== "")
        ? Number(cost)
        : NaN;
    if (!Number.isFinite(taskCost) || taskCost < 0) {
      return res.status(400).json({
        success: false,
        message: "Cost must be a non-negative number",
      });
    }

    if (
      !mongoose.isValidObjectId(projectId) ||
      !mongoose.isValidObjectId(trainerId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Valid projectId and trainerId are required",
      });
    }

    const project = await ActiveClient.findById(projectId);
    if (!project) {
      return res.status(404).json({
        success: false,
        message: "Active client project not found",
      });
    }

    const trainer = await User.findOne({ _id: trainerId, role: "trainer" });
    if (!trainer) {
      return res.status(404).json({
        success: false,
        message: "Selected trainer not found",
      });
    }

    const task = await Task.create({
      projectName: project.projectName,
      activeClientId: project._id,
      trainerId: trainer._id,
      title: title.trim(),
      description: description.trim(),
      dueDate: deadline,
      cost: taskCost,
      assignedBy: req.user.userId,
    });

    const populatedTask = await Task.findById(task._id)
      .populate("activeClientId", "clientName projectName")
      .populate("trainerId", "name email designation profilePhoto")
      .populate("assignedBy", "name email role");

    return res.status(201).json({
      success: true,
      message: "Task assigned to trainer successfully",
      data: populatedTask,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getEmployeeAssignedProjects = async (req, res) => {
  try {
    const userId = req.user.userId;

    const projects = await ActiveClient.find({
      "tasks.assignee": userId,
    })
      .populate("tasks.assignee", "name email")
      .populate("submissions.employeeId", "name email profilePhoto");

    res.status(200).json({
      success: true,
      data: projects,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const submitDailyResponsibility = async (req, res) => {
  try {
    const { projectId, taskId, comment } = req.body;
    const employeeId = req.user.userId;

    if (!projectId || !taskId) {
      return res.status(400).json({
        success: false,
        message: "Project ID and Task ID are required",
      });
    }

    const project = await ActiveClient.findById(projectId);
    if (!project) {
      return res.status(404).json({
        success: false,
        message: "Project not found",
      });
    }

    const targetTask = project.tasks.id(taskId);
    if (!targetTask) {
      return res.status(404).json({
        success: false,
        message: "Assigned task not found in this project",
      });
    }

    if (targetTask.assignee.toString() !== employeeId) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to submit for this task",
      });
    }

    let screenshotUrl = "";
    if (req.file) {
      screenshotUrl = await uploadToCloudinary(req.file.buffer);
    } else if (req.body.screenshot) {
      screenshotUrl = req.body.screenshot;
    }

    const daysString = targetTask.days.join(", ");

    project.submissions.push({
      employeeId,
      taskId,
      taskText: `[${targetTask.week} | Days: ${daysString}] ${targetTask.text}`,
      comment: comment || "",
      screenshot: screenshotUrl,
      submittedAt: new Date(),
    });

    await project.save();

    res.status(200).json({
      success: true,
      message: "Daily responsibility submitted successfully",
      data: project,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const deleteActiveClientProject = async (req, res) => {
  try {
    const { id } = req.params;
    await ActiveClient.findByIdAndDelete(id);

    res.status(200).json({
      success: true,
      message: "Project deleted successfully",
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

module.exports = {
  createActiveClientProject,
  getAllActiveClients,
  assignTaskToActiveClient,
  getEmployeeAssignedProjects,
  submitDailyResponsibility,
  deleteActiveClientProject,
};
