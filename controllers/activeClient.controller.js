const ActiveClient = require("../models/activeClient.model");
const { uploadToCloudinary } = require("../config/cloudinary");

const createActiveClientProject = async (req, res) => {
  try {
    const { clientName, projectName, description, monthYear, tasks } = req.body;

    if (!clientName || !projectName || !monthYear) {
      return res.status(400).json({
        success: false,
        message: "Client name, project name, and month-year are required",
      });
    }

    let parsedTasks = [];
    if (tasks) {
      parsedTasks = typeof tasks === "string" ? JSON.parse(tasks) : tasks;
    }

    const newProject = await ActiveClient.create({
      clientName,
      projectName,
      description,
      monthYear,
      tasks: parsedTasks,
    });

    res.status(201).json({
      success: true,
      message:
        "Client project assigned successfully with flexible day scheduling",
      data: newProject,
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
      .populate("tasks.assignee", "name email department profilePhoto")
      .populate("submissions.employeeId", "name email department profilePhoto")
      .sort({ createdAt: -1 });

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
  getEmployeeAssignedProjects,
  submitDailyResponsibility,
  deleteActiveClientProject,
};
