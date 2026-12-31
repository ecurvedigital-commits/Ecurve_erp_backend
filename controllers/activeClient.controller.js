const { hasScreenshot } = require("../utils/roles");
const ActiveClient = require("../models/activeClient.model");
const ClientProject = require("../models/clientProject.model");
const Task = require("../models/task.model");
const User = require("../models/user.model");
const mongoose = require("mongoose");
const { uploadToCloudinary } = require("../config/cloudinary");
const {
  normalizeDates,
  refreshPromiseStatus,
  serializePromise,
  notifyPromiseAssigned,
  resolveAssignee,
} = require("../utils/clientPromise");

const isValidDateOnly = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const parsedDate = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(parsedDate.getTime()) &&
    parsedDate.toISOString().slice(0, 10) === value
  );
};

const createActiveClientProject = async (req, res) => {
  try {
    const {
      clientProjectId,
      projectDescription,
      title,
      taskDescription,
      deadline,
      cost,
      trainerId,
    } = req.body;

    if (
      !mongoose.isValidObjectId(clientProjectId) ||
      !mongoose.isValidObjectId(trainerId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Valid clientProjectId and trainerId are required",
      });
    }

    if (!isValidDateOnly(deadline)) {
      return res.status(400).json({
        success: false,
        message: "Deadline must be a valid YYYY-MM-DD date",
      });
    }

    if (
      typeof projectDescription !== "string" ||
      !projectDescription.trim() ||
      typeof title !== "string" ||
      !title.trim() ||
      typeof taskDescription !== "string" ||
      !taskDescription.trim() ||
      cost === undefined ||
      cost === null ||
      !trainerId
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Project description, task title, task description, deadline, cost, and trainer are required",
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

    const [clientProject, trainer] = await Promise.all([
      ClientProject.findById(clientProjectId),
      User.findOne({ _id: trainerId, role: "trainer" }),
    ]);

    if (!clientProject) {
      return res.status(404).json({
        success: false,
        message: "Selected client project not found",
      });
    }

    if (!trainer) {
      return res.status(404).json({
        success: false,
        message: "Selected trainer not found",
      });
    }

    const deadlineDate = new Date(`${deadline}T00:00:00.000Z`);
    const monthYear = `${deadlineDate.toLocaleString("en-US", {
      month: "long",
      timeZone: "UTC",
    })} ${deadlineDate.getUTCFullYear()}`;

    const newProject = await ActiveClient.create({
      clientProjectId: clientProject._id,
      clientName: clientProject.clientName,
      projectName: clientProject.projectName,
      description: projectDescription.trim(),
      monthYear,
    });

    let task;
    try {
      task = await Task.create({
        projectName: clientProject.projectName,
        activeClientId: newProject._id,
        trainerId: trainer._id,
        title: title.trim(),
        description: taskDescription.trim(),
        dueDate: deadline,
        cost: taskCost,
        assignedBy: req.user.userId,
      });
    } catch (error) {
      await ActiveClient.findByIdAndDelete(newProject._id);
      throw error;
    }

    const [projectData, populatedTask] = await Promise.all([
      ActiveClient.findById(newProject._id)
        .select("-tasks")
        .populate("clientProjectId", "clientName projectName"),
      Task.findById(task._id)
        .populate("activeClientId", "clientName projectName monthYear")
        .populate("trainerId", "name email designation profilePhoto")
        .populate("assignedBy", "name email role"),
    ]);

    return res.status(201).json({
      success: true,
      message: "Active client project created and task assigned to trainer",
      data: {
        ...projectData.toObject(),
        assignedTasks: [populatedTask],
      },
    });
  } catch (error) {
    return res.status(500).json({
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

const getActiveClientOptions = async (req, res) => {
  try {
    const clients = await ActiveClient.find()
      .select("clientName projectName monthYear promises")
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      data: clients,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

// The id may belong to an ActiveClient or to a ClientProject (the full client list).
const findTargetClients = async (id) => {
  const direct = await ActiveClient.findById(id);
  if (direct) return [direct];
  return ActiveClient.find({ clientProjectId: id }).sort({ createdAt: -1 });
};

const createActiveClientPromise = async (req, res) => {
  try {
    const { id } = req.params;
    const { promise, lastDate, dates, assigneeId } = req.body || {};

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "A valid active client ID is required",
      });
    }

    if (typeof promise !== "string" || !promise.trim()) {
      return res.status(400).json({
        success: false,
        message: "Promise text is required",
      });
    }

    let promiseDates = null;
    if (dates !== undefined) {
      promiseDates = normalizeDates(dates);
      if (!promiseDates) {
        return res.status(400).json({
          success: false,
          message: "dates must be a non-empty list of valid YYYY-MM-DD dates",
        });
      }
    } else if (isValidDateOnly(lastDate)) {
      promiseDates = [lastDate];
    } else {
      return res.status(400).json({
        success: false,
        message: "lastDate must be a valid YYYY-MM-DD date",
      });
    }

    let assignee = null;
    if (assigneeId) {
      const resolved = await resolveAssignee({
        assigneeId,
        actor: { role: req.user.role },
      });
      if (resolved.error) {
        return res.status(400).json({ success: false, message: resolved.error });
      }
      assignee = resolved.user;
    }

    let client = (await findTargetClients(id))[0];
    if (!client) {
      // Client exists only as a ClientProject so far: keep its promises on a stub record.
      const clientProject = await ClientProject.findById(id);
      if (!clientProject) {
        return res.status(404).json({
          success: false,
          message: "Client not found",
        });
      }
      const now = new Date();
      client = new ActiveClient({
        clientProjectId: clientProject._id,
        clientName: clientProject.clientName,
        projectName: clientProject.projectName,
        description: clientProject.description || "",
        monthYear: `${now.toLocaleString("en-US", { month: "long", timeZone: "Asia/Kolkata" })} ${now.getFullYear()}`,
      });
    }

    client.promises.push({
      promise: promise.trim(),
      lastDate: promiseDates[promiseDates.length - 1],
      dates: promiseDates,
      createdBy: req.user.userId,
      ...(assignee
        ? {
            assignedTo: assignee._id,
            assignedBy: req.user.userId,
            assignedAt: new Date(),
            assignmentHistory: [{ from: req.user.userId, to: assignee._id }],
          }
        : {}),
    });
    await client.save();

    if (assignee) {
      await notifyPromiseAssigned({
        client,
        promise: client.promises[client.promises.length - 1],
        assigneeId: assignee._id,
        senderId: req.user.userId,
      });
    }

    return res.status(201).json({
      success: true,
      message: "Promise created successfully",
      data: {
        activeClientId: client._id,
        clientName: client.clientName,
        projectName: client.projectName,
        promise: client.promises[client.promises.length - 1],
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getActiveClientPromises = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "A valid active client ID is required",
      });
    }

    const targets = await findTargetClients(id);
    const ids = targets.map((item) => item._id);
    const clients = ids.length
      ? await ActiveClient.find({ _id: { $in: ids } })
          .select("clientName projectName promises")
          .populate("promises.assignedTo", "name role")
          .populate("promises.assignedBy", "name role")
      : [];
    if (clients.length === 0) {
      const clientProject = await ClientProject.findById(id).select(
        "clientName projectName",
      );
      if (!clientProject) {
        return res.status(404).json({
          success: false,
          message: "Client not found",
        });
      }
      return res.status(200).json({
        success: true,
        data: {
          clientName: clientProject.clientName,
          projectName: clientProject.projectName,
          promises: [],
        },
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        clientName: clients[0].clientName,
        projectName: clients[0].projectName,
        promises: clients.flatMap((client) =>
          client.promises.map((item) => serializePromise(client, item)),
        ),
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const updateActiveClientPromise = async (req, res) => {
  try {
    const { id, promiseId } = req.params;
    const { promise, lastDate, dates } = req.body || {};

    if (
      !mongoose.isValidObjectId(id) ||
      !mongoose.isValidObjectId(promiseId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Valid active client ID and promise ID are required",
      });
    }

    if (promise === undefined && lastDate === undefined && dates === undefined) {
      return res.status(400).json({
        success: false,
        message: "At least one of promise or lastDate is required",
      });
    }

    if (
      promise !== undefined &&
      (typeof promise !== "string" || !promise.trim())
    ) {
      return res.status(400).json({
        success: false,
        message: "Promise text must be a non-empty string",
      });
    }

    if (lastDate !== undefined && !isValidDateOnly(lastDate)) {
      return res.status(400).json({
        success: false,
        message: "lastDate must be a valid YYYY-MM-DD date",
      });
    }

    const normalizedDates = dates !== undefined ? normalizeDates(dates) : null;
    if (dates !== undefined && !normalizedDates) {
      return res.status(400).json({
        success: false,
        message: "dates must be a non-empty list of valid YYYY-MM-DD dates",
      });
    }

    const client = await ActiveClient.findById(id);
    if (!client) {
      return res.status(404).json({
        success: false,
        message: "Active client not found",
      });
    }

    const clientPromise = client.promises.id(promiseId);
    if (!clientPromise) {
      return res.status(404).json({
        success: false,
        message: "Promise not found for this active client",
      });
    }

    if (promise !== undefined && promise.trim() !== clientPromise.promise) {
      clientPromise.promise = promise.trim();
      clientPromise.targetCount = null; // the new text decides the count again
    }
    if (normalizedDates) {
      clientPromise.dates = normalizedDates;
      clientPromise.lastDate = normalizedDates[normalizedDates.length - 1];
      const keep = new Set(normalizedDates);
      clientPromise.completedDates = (clientPromise.completedDates || []).filter(
        (date) => keep.has(date),
      );
    } else if (lastDate !== undefined) {
      clientPromise.lastDate = lastDate;
      clientPromise.dates = [lastDate];
      clientPromise.completedDates = (clientPromise.completedDates || []).filter(
        (date) => date === lastDate,
      );
    }
    refreshPromiseStatus(clientPromise);
    await client.save();

    return res.status(200).json({
      success: true,
      message: "Promise updated successfully",
      data: clientPromise,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const deleteActiveClientPromise = async (req, res) => {
  try {
    const { id, promiseId } = req.params;
    if (
      !mongoose.isValidObjectId(id) ||
      !mongoose.isValidObjectId(promiseId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Valid active client ID and promise ID are required",
      });
    }

    const client = await ActiveClient.findById(id);
    if (!client) {
      return res.status(404).json({
        success: false,
        message: "Active client not found",
      });
    }

    const clientPromise = client.promises.id(promiseId);
    if (!clientPromise) {
      return res.status(404).json({
        success: false,
        message: "Promise not found for this active client",
      });
    }

    client.promises.pull(promiseId);
    await client.save();

    return res.status(200).json({
      success: true,
      message: "Promise deleted successfully",
      data: { promiseId },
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

    if (!hasScreenshot(req.file ? [req.file] : [])) {
      return res.status(400).json({
        success: false,
        message: "Attach a screenshot to submit this responsibility",
      });
    }
    const screenshotUrl = await uploadToCloudinary(req.file.buffer);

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
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "A valid active client ID is required",
      });
    }

    const project = await ActiveClient.findByIdAndDelete(id);
    if (!project) {
      return res.status(404).json({
        success: false,
        message: "Active client project not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Project deleted successfully",
      data: { id: project._id },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

module.exports = {
  createActiveClientProject,
  getAllActiveClients,
  getActiveClientOptions,
  createActiveClientPromise,
  getActiveClientPromises,
  updateActiveClientPromise,
  deleteActiveClientPromise,
  getEmployeeAssignedProjects,
  submitDailyResponsibility,
  deleteActiveClientProject,
};
