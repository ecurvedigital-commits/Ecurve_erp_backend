const ActiveClient = require("../models/activeClient.model");
const { uploadToCloudinary } = require("../config/cloudinary");

const createActiveClientProject = async (req, res) => {
  try {
    const { clientName, projectName, description, deadline, tasks } = req.body;

    if (!clientName || !projectName) {
      return res.status(400).json({
        success: false,
        message: "Client name and project name are required",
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
      deadline,
      tasks: parsedTasks,
    });

    res.status(201).json({
      success: true,
      message: "Client project and responsibilities assigned successfully",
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
    const { projectId, taskText, comment } = req.body;
    const employeeId = req.user.userId;

    if (!projectId || !taskText) {
      return res.status(400).json({
        success: false,
        message: "Project ID and task details are required",
      });
    }

    let screenshotUrl = "";
    if (req.file) {
      screenshotUrl = await uploadToCloudinary(req.file.buffer);
    } else if (req.body.screenshot) {
      screenshotUrl = req.body.screenshot;
    }

    const project = await ActiveClient.findById(projectId);
    if (!project) {
      return res.status(404).json({
        success: false,
        message: "Project not found",
      });
    }

    project.submissions.push({
      employeeId,
      taskText,
      comment: comment || "",
      screenshot: screenshotUrl,
      submittedAt: new Date(),
    });

    await project.save();

    res.status(200).json({
      success: true,
      message: "Daily responsibility submitted successfully with screenshot",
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