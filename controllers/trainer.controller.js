const mongoose = require("mongoose");
const User = require("../models/user.model");
const Project = require("../models/project.model");
const Task = require("../models/task.model");
const Notification = require("../models/notification.model");
const ClientProject = require("../models/clientProject.model");
const ClientProjectAssignment = require("../models/clientProjectAssignment.model");
const EmployeeProjectTask = require("../models/employeeProjectTask.model");
const {
  getProjectUploadProductivity,
} = require("../utils/projectUploadProductivity");
const {
  getIndiaDate,
  getClientProjectDailyTaskReport,
} = require("../utils/clientProjectDailyTaskReport");
const {
  getProjectOnboardingSummary,
  isValidMonth,
} = require("../utils/projectOnboardingTarget");
const { getTodayEmployeeAbsences } = require("../utils/todayEmployeeAbsences");
const ContentCreatorVideo = require("../models/contentCreatorVideo.model");
const MarketingTarget = require("../models/marketingTarget.model");
const MarketingSubmission = require("../models/marketingSubmission.model");

const createTaskAssignmentNotification = (task, employeeId, trainerId) =>
  Notification.create({
    recipientId: employeeId,
    senderId: trainerId,
    projectId: task.projectId,
    clientProjectId: task.clientProjectId,
    taskId: task._id,
    type: "task_assigned",
    title: "New task assigned",
    message: `The task "${task.title}" on project "${task.projectName}" has been assigned to you.`,
  });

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

const createTrainerProject = async (req, res) => {
  try {
    const { projectName, deadline, description = "" } = req.body;

    if (
      typeof projectName !== "string" ||
      !projectName.trim() ||
      !isValidDateOnly(deadline) ||
      typeof description !== "string"
    ) {
      return res.status(400).json({
        success: false,
        message:
          "projectName, a valid deadline (YYYY-MM-DD), and an optional description are required",
      });
    }

    const project = await Project.create({
      projectName: projectName.trim(),
      deadline,
      description: description.trim(),
      trainerId: req.user.userId,
      assignedBy: req.user.userId,
    });

    return res.status(201).json({
      success: true,
      message: "Project created successfully",
      project,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const createTrainerTask = async (req, res) => {
  try {
    const {
      projectId,
      employeeId,
      title,
      description,
      frequency,
      dueDate,
      clientProjectId,
      priority,
    } = req.body;

    // A task belongs to a client project or to one of the trainer's projects.
    const isClientProject = mongoose.isValidObjectId(clientProjectId);
    if (
      (!isClientProject && !mongoose.isValidObjectId(projectId)) ||
      !mongoose.isValidObjectId(employeeId) ||
      typeof title !== "string" ||
      !title.trim() ||
      typeof description !== "string" ||
      !description.trim()
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Valid project, employeeId, title, and description are required",
      });
    }

    const normalizedFrequency =
      typeof frequency === "string" ? frequency.toLowerCase() : "daily";
    if (!["daily", "weekly"].includes(normalizedFrequency)) {
      return res.status(400).json({
        success: false,
        message: "frequency must be daily or weekly",
      });
    }

    if (dueDate !== undefined && !isValidDateOnly(dueDate)) {
      return res.status(400).json({
        success: false,
        message: "dueDate must be a valid YYYY-MM-DD date",
      });
    }

    const [project, employee] = await Promise.all([
      isClientProject
        ? ClientProject.findById(clientProjectId)
        : Project.findOne({ _id: projectId, trainerId: req.user.userId }),
      User.findOne({
        _id: employeeId,
        role: "employee",
        isActive: { $ne: false },
      }),
    ]);

    if (!project) {
      return res.status(404).json({
        success: false,
        message: "Project not found or not created by you",
      });
    }

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Active employee not found",
      });
    }

    const taskDueDate = dueDate || project.deadline || null;
    if (
      isValidDateOnly(project.deadline) &&
      taskDueDate > project.deadline
    ) {
      return res.status(400).json({
        success: false,
        message: "Task dueDate cannot be after the project deadline",
      });
    }

    const task = await Task.create({
      ...(isClientProject
        ? { clientProjectId: project._id }
        : { projectId: project._id }),
      ...(["Low", "Medium", "High", "Urgent"].includes(priority) && {
        priority,
      }),
      projectName: project.projectName,
      trainerId: req.user.userId,
      employeeId: employee._id,
      assignedBy: req.user.userId,
      title: title.trim(),
      description: description.trim(),
      frequency: normalizedFrequency,
      dueDate: taskDueDate,
    });

    if (isClientProject) {
      await ClientProjectAssignment.updateOne(
        { clientProjectId: project._id, employeeId: employee._id },
        { $setOnInsert: { trainerId: req.user.userId } },
        { upsert: true },
      );
    }

    try {
      await createTaskAssignmentNotification(task, employee._id, req.user.userId);
    } catch (error) {
      return res.status(500).json({
        success: false,
        message:
          "Task was assigned, but the employee notification could not be saved",
        details: error.message,
      });
    }

    return res.status(201).json({
      success: true,
      message: `${normalizedFrequency} task assigned successfully`,
      task,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getTrainerDashboard = async (req, res) => {
  try {
    const trainerId = req.user.userId;
    const adminIds = await User.distinct("_id", { role: "admin" });

    const trainer = await User.findById(trainerId).select("-password");

    const [
      projectsCount,
      tasksCount,
      recentProjects,
      recentTasks,
      creatorVideosCount,
      pendingCreatorVideosCount,
      recentCreatorVideos,
      marketingEmployeesCount,
      assignedMarketingEmployeesCount,
      pendingMarketingSubmissionsCount,
      pendingTaskSubmissionsCount,
      projectUploadProductivity,
      projectOnboarding,
      attendanceOverview,
    ] = await Promise.all([
        Project.countDocuments({ trainerId }),
        Task.countDocuments({ trainerId }),
        Project.find({ trainerId })
          .populate("assignedBy", "name email role")
          .populate(
            "assignedEmployees",
            "name email designation department profilePhoto",
          )
          .sort({ createdAt: -1 })
          .limit(5),
        Task.find({ trainerId })
          .populate("activeClientId", "clientName projectName")
          .populate("employeeId", "name email designation department profilePhoto")
          .populate("submissions.employeeId", "name email")
          .populate("assignedBy", "name email role")
          .sort({ createdAt: -1 }),
        ContentCreatorVideo.countDocuments({ trainerId }),
        ContentCreatorVideo.countDocuments({
          trainerId,
          reviewStatus: "pending",
        }),
        ContentCreatorVideo.find({ trainerId })
          .populate("creatorId", "name email profilePhoto")
          .populate(
            "taskId",
            "title script topic description taskDate scheduleType periodStart periodEnd periodMonth videoCount logoUrl status",
          )
          .sort({ submittedAt: -1 })
          .limit(5),
        User.countDocuments({
          role: "marketing_employee",
          isActive: { $ne: false },
        }),
        MarketingTarget.distinct("marketingEmployeeId", {
          isActive: { $ne: false },
          $or: [
            { trainerId },
            { assignmentScope: "all_trainers" },
            { trainerId: { $in: adminIds } },
          ],
        }).then((employeeIds) => employeeIds.length),
        MarketingSubmission.countDocuments({
          reviewStatus: "pending",
          $or: [
            { trainerId },
            { assignmentScope: "all_trainers" },
            { trainerId: { $in: adminIds } },
          ],
        }),
        Task.countDocuments({
          trainerId,
          submissions: {
            $elemMatch: { reviewStatus: "Pending" },
          },
        }),
        getProjectUploadProductivity({ trainerId }),
        getProjectOnboardingSummary(),
        getTodayEmployeeAbsences(),
      ]);

    res.status(200).json({
      success: true,
      message: "Welcome to Trainer dashboard",
      profile: trainer,
      stats: {
        totalAssignedProjects: projectsCount,
        totalAssignedTasks: tasksCount,
        totalCreatorVideoSubmissions: creatorVideosCount,
        pendingCreatorVideoReviews: pendingCreatorVideosCount,
        totalMarketingEmployees: marketingEmployeesCount,
        assignedMarketingEmployees: assignedMarketingEmployeesCount,
        pendingMarketingSubmissions: pendingMarketingSubmissionsCount,
        pendingTaskSubmissions: pendingTaskSubmissionsCount,
      },
      projectUploadProductivity: {
        totalEmployees: projectUploadProductivity.length,
        employees: projectUploadProductivity,
      },
      projectOnboarding,
      attendanceOverview,
      recentProjects,
      recentTasks,
      recentCreatorVideos,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getTrainerProjectOnboardingSummary = async (req, res) => {
  try {
    const { month, date } = req.query;
    if (month !== undefined && !isValidMonth(month)) {
      return res.status(400).json({
        success: false,
        message: "month must be in YYYY-MM format",
      });
    }
    if (date !== undefined && !isValidDateOnly(date)) {
      return res.status(400).json({
        success: false,
        message: "date must be a valid YYYY-MM-DD date",
      });
    }
    if (month && date && date.slice(0, 7) !== month) {
      return res.status(400).json({
        success: false,
        message: "date must belong to the selected month",
      });
    }

    const data = await getProjectOnboardingSummary({ month, date });
    return res.status(200).json({ success: true, data });
  } catch (error) {
    return res.status(500).json({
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
      .populate(
        "assignedEmployees",
        "name email designation department profilePhoto",
      )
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

const getTrainerClientProjects = async (req, res) => {
  try {
    const projects = await ClientProject.find({
      $or: [
        { completionPercentage: { $lt: 100 } },
        { completionPercentage: { $exists: false } },
      ],
    })
      .select("clientName projectName completionPercentage")
      .sort({ clientName: 1, projectName: 1 });

    return res.status(200).json({
      success: true,
      total: projects.length,
      projects,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const assignClientProjectToEmployee = async (req, res) => {
  try {
    const { clientProjectId, employeeId } = req.body || {};
    if (
      !mongoose.isValidObjectId(clientProjectId) ||
      !mongoose.isValidObjectId(employeeId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Valid clientProjectId and employeeId are required",
      });
    }

    const [clientProject, employee] = await Promise.all([
      ClientProject.findById(clientProjectId),
      User.findOne({
        _id: employeeId,
        role: "employee",
        isActive: { $ne: false },
      }),
    ]);

    if (!clientProject || clientProject.completionPercentage >= 100) {
      return res.status(404).json({
        success: false,
        message: "Active client project not found",
      });
    }

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Active employee not found",
      });
    }

    const existingAssignment = await ClientProjectAssignment.findOne({
      clientProjectId: clientProject._id,
      employeeId: employee._id,
    });
    if (existingAssignment) {
      return res.status(409).json({
        success: false,
        message: "This project is already assigned to the selected employee",
      });
    }

    let assignment;
    try {
      assignment = await ClientProjectAssignment.create({
        clientProjectId: clientProject._id,
        trainerId: req.user.userId,
        employeeId: employee._id,
      });
    } catch (error) {
      if (error.code === 11000) {
        return res.status(409).json({
          success: false,
          message: "This project is already assigned to the selected employee",
        });
      }
      throw error;
    }

    try {
      await Notification.create({
        recipientId: employee._id,
        senderId: req.user.userId,
        clientProjectId: clientProject._id,
        type: "project_assigned",
        title: "New project assigned",
        message: `The project "${clientProject.projectName}" for client "${clientProject.clientName}" has been assigned to you.`,
      });
    } catch (error) {
      return res.status(500).json({
        success: false,
        message:
          "Project was assigned, but the employee notification could not be saved",
        details: error.message,
      });
    }

    const populatedAssignment = await ClientProjectAssignment.findById(
      assignment._id,
    )
      .populate("clientProjectId", "clientName projectName completionPercentage")
      .populate("employeeId", "name email designation department profilePhoto")
      .populate("trainerId", "name email");

    return res.status(201).json({
      success: true,
      message: "Project assigned to employee successfully",
      data: populatedAssignment,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getTrainerClientProjectAssignments = async (req, res) => {
  try {
    const assignments = await ClientProjectAssignment.find({
      trainerId: req.user.userId,
    })
      .populate("clientProjectId", "clientName projectName completionPercentage")
      .populate("employeeId", "name email designation department profilePhoto")
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      total: assignments.length,
      assignments,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getClientProjectAssignmentTasks = async (req, res) => {
  try {
    const { assignmentId } = req.params;
    if (!mongoose.isValidObjectId(assignmentId)) {
      return res.status(400).json({
        success: false,
        message: "A valid assignmentId is required",
      });
    }

    const assignment = await ClientProjectAssignment.findOne({
      _id: assignmentId,
      trainerId: req.user.userId,
    });
    if (!assignment) {
      return res.status(404).json({
        success: false,
        message: "Project assignment not found",
      });
    }

    const tasks = await EmployeeProjectTask.find({
      assignmentId: assignment._id,
      trainerId: req.user.userId,
    })
      .populate("employeeId", "name email designation department profilePhoto")
      .populate("clientProjectId", "clientName projectName")
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      total: tasks.length,
      tasks,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getClientProjectAssignmentEmployees = async (req, res) => {
  try {
    const employees = await User.find({
      role: "employee",
      isActive: { $ne: false },
    })
      .select("_id name email designation department profilePhoto")
      .sort({ name: 1 });

    return res.status(200).json({
      success: true,
      total: employees.length,
      employees,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getEmployeeClientProjectTaskUploads = async (req, res) => {
  try {
    const { employeeId, date } = req.query;
    if (!mongoose.isValidObjectId(employeeId)) {
      return res.status(400).json({
        success: false,
        message: "A valid employeeId is required",
      });
    }

    if (!isValidDateOnly(date)) {
      return res.status(400).json({
        success: false,
        message: "date must be a valid YYYY-MM-DD date",
      });
    }

    const employee = await User.findOne({
      _id: employeeId,
      role: "employee",
      isActive: { $ne: false },
    }).select("_id name email designation department profilePhoto");

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Active employee not found",
      });
    }

    const startDate = new Date(`${date}T00:00:00+05:30`);
    const endDate = new Date(startDate.getTime() + 24 * 60 * 60 * 1000);
    const tasks = await EmployeeProjectTask.find({
      trainerId: req.user.userId,
      employeeId: employee._id,
      createdAt: { $gte: startDate, $lt: endDate },
    })
      .populate("clientProjectId", "clientName projectName")
      .sort({ createdAt: -1 })
      .lean();

    const projectsById = new Map();
    for (const task of tasks) {
      if (!task.clientProjectId) {
        continue;
      }

      const projectId = task.clientProjectId._id.toString();
      let project = projectsById.get(projectId);
      if (!project) {
        project = {
          clientProject: task.clientProjectId,
          taskCount: 0,
          tasks: [],
        };
        projectsById.set(projectId, project);
      }

      project.taskCount += 1;
      project.tasks.push(task);
    }

    const projects = [...projectsById.values()].map((project) => ({
      ...project,
      message: `${employee.name} uploaded ${project.taskCount} task${
        project.taskCount === 1 ? "" : "s"
      } on ${project.clientProject.projectName} for ${date}.`,
    }));

    return res.status(200).json({
      success: true,
      message:
        tasks.length === 0
          ? "No tasks found for this employee on the selected date"
          : "Employee uploads retrieved successfully",
      employee,
      date,
      totalTasks: tasks.length,
      projects,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getTrainerEmployeeDailyProjectTasks = async (req, res) => {
  try {
    const { employeeId } = req.query;
    const date = req.query.date === undefined ? getIndiaDate() : req.query.date;
    if (!mongoose.isValidObjectId(employeeId)) {
      return res.status(400).json({
        success: false,
        message: "A valid employeeId is required",
      });
    }
    if (!isValidDateOnly(date)) {
      return res.status(400).json({
        success: false,
        message: "date must be a valid YYYY-MM-DD date",
      });
    }

    const employee = await User.findOne({
      _id: employeeId,
      role: "employee",
      isActive: { $ne: false },
    }).select("_id name email designation department profilePhoto");
    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Active employee not found",
      });
    }

    const report = await getClientProjectDailyTaskReport({
      employeeId: employee._id,
      trainerId: req.user.userId,
      date,
    });

    return res.status(200).json({
      success: true,
      ...report,
      employee,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const deleteEmployeeClientProjectTaskUpload = async (req, res) => {
  try {
    const { taskId } = req.params;
    if (!mongoose.isValidObjectId(taskId)) {
      return res.status(400).json({
        success: false,
        message: "A valid taskId is required",
      });
    }

    const task = await EmployeeProjectTask.findOne({
      _id: taskId,
      trainerId: req.user.userId,
    });
    if (!task) {
      return res.status(404).json({
        success: false,
        message: "Uploaded task not found or not assigned by you",
      });
    }

    await task.deleteOne();

    return res.status(200).json({
      success: true,
      message: "Employee task upload deleted successfully",
      data: { taskId: task._id },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getTrainerProductivity = async (req, res) => {
  try {
    const tasks = await Task.find({
      trainerId: req.user.userId,
      employeeId: { $ne: null },
    })
      .select("employeeId submissions")
      .populate("employeeId", "name email designation department profilePhoto")
      .lean();

    const productivityByEmployee = new Map();
    for (const task of tasks) {
      if (!task.employeeId) {
        continue;
      }

      const employeeId = task.employeeId._id.toString();
      let productivity = productivityByEmployee.get(employeeId);
      if (!productivity) {
        productivity = {
          employee: task.employeeId,
          totalTasks: 0,
          approvedTasks: 0,
          pendingTasks: 0,
          rejectedTasks: 0,
          awaitingSubmissionTasks: 0,
        };
        productivityByEmployee.set(employeeId, productivity);
      }

      productivity.totalTasks += 1;
      const employeeSubmissions = task.submissions.filter(
        (submission) =>
          submission.employeeId &&
          submission.employeeId.toString() === employeeId,
      );
      const latestSubmission = employeeSubmissions.reduce(
        (latest, submission) =>
          !latest ||
          new Date(submission.submittedAt) > new Date(latest.submittedAt)
            ? submission
            : latest,
        null,
      );
      if (!latestSubmission) {
        productivity.awaitingSubmissionTasks += 1;
      } else if (latestSubmission.reviewStatus === "Accepted") {
        productivity.approvedTasks += 1;
      } else if (latestSubmission.reviewStatus === "Pending") {
        productivity.pendingTasks += 1;
      } else if (latestSubmission.reviewStatus === "Rejected") {
        productivity.rejectedTasks += 1;
      }
    }

    const employees = [...productivityByEmployee.values()]
      .map((productivity) => ({
        ...productivity,
        productivity:
          productivity.totalTasks === 0
            ? 0
            : Math.round(
                (productivity.approvedTasks / productivity.totalTasks) * 100,
              ),
      }))
      .sort(
        (first, second) =>
          first.productivity - second.productivity ||
          first.employee.name.localeCompare(second.employee.name),
      );

    return res.status(200).json({
      success: true,
      formula: "approvedTasks / totalTasks * 100",
      totalEmployees: employees.length,
      employees,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getTrainerProjectProductivityEmployees = async (req, res) => {
  try {
    const employees = await User.find({
      role: "employee",
      isActive: { $ne: false },
    })
      .select("_id name email designation department profilePhoto")
      .sort({ name: 1 });

    return res.status(200).json({
      success: true,
      total: employees.length,
      employees,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getTrainerEmployeeProjectProductivity = async (req, res) => {
  try {
    const { employeeId } = req.params;
    if (!mongoose.isValidObjectId(employeeId)) {
      return res.status(400).json({
        success: false,
        message: "A valid employeeId is required",
      });
    }

    const employee = await User.findOne({
      _id: employeeId,
      role: "employee",
      isActive: { $ne: false },
    }).select("_id name email designation department profilePhoto");
    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Active employee not found",
      });
    }

    const [productivity] = await getProjectUploadProductivity({
      employeeId: employee._id,
    });
    if (!productivity) {
      return res.status(404).json({
        success: false,
        message: "No productivity data found for this employee",
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        ...productivity,
        employee,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getEmployeesList = async (req, res) => {
  try {
    const employees = await User.find({
      role: "employee",
      isActive: { $ne: false },
    })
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

const assignProjectToEmployees = async (req, res) => {
  try {
    const { projectId } = req.params;
    const { employeeIds } = req.body || {};

    if (
      !mongoose.isValidObjectId(projectId) ||
      !Array.isArray(employeeIds) ||
      employeeIds.length === 0 ||
      employeeIds.some((employeeId) => !mongoose.isValidObjectId(employeeId))
    ) {
      return res.status(400).json({
        success: false,
        message: "Valid projectId and a non-empty array of employee IDs are required",
      });
    }

    const uniqueEmployeeIds = [...new Set(employeeIds.map(String))];
    const project = await Project.findOne({
      _id: projectId,
      trainerId: req.user.userId,
    });

    if (!project) {
      return res.status(404).json({
        success: false,
        message: "Project not found or not assigned to you",
      });
    }

    const activeEmployees = await User.find({
      _id: { $in: uniqueEmployeeIds },
      role: "employee",
      isActive: { $ne: false },
    }).select("_id");

    if (activeEmployees.length !== uniqueEmployeeIds.length) {
      return res.status(404).json({
        success: false,
        message: "One or more selected employees are missing or inactive",
      });
    }

    const previouslyAssignedIds = new Set(
      project.assignedEmployees.map((employeeId) => employeeId.toString()),
    );
    const newlyAssignedEmployees = activeEmployees.filter(
      (employee) => !previouslyAssignedIds.has(employee._id.toString()),
    );

    project.assignedEmployees = uniqueEmployeeIds;
    await project.save();

    if (newlyAssignedEmployees.length > 0) {
      try {
        await Notification.insertMany(
          newlyAssignedEmployees.map((employee) => ({
            recipientId: employee._id,
            senderId: req.user.userId,
            projectId: project._id,
            type: "project_assigned",
            title: "New project assigned",
            message: `The project "${project.projectName}" has been assigned to you.`,
          })),
        );
      } catch (error) {
        return res.status(500).json({
          success: false,
          message:
            "Project was assigned, but employee notifications could not be saved",
          details: error.message,
        });
      }
    }

    const updatedProject = await Project.findById(projectId)
      .populate("assignedBy", "name email role")
      .populate(
        "assignedEmployees",
        "name email designation department profilePhoto",
      );

    res.status(200).json({
      success: true,
      message: `Project assigned to ${updatedProject.assignedEmployees.length} employee(s) successfully`,
      project: updatedProject,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const updateTrainerProjectStatus = async (req, res) => {
  try {
    const { projectId } = req.params;
    const { status } = req.body || {};
    const validStatuses = ["assigned", "in-progress", "completed"];

    if (
      !mongoose.isValidObjectId(projectId) ||
      typeof status !== "string" ||
      !validStatuses.includes(status.toLowerCase())
    ) {
      return res.status(400).json({
        success: false,
        message: "A valid project ID and status (assigned, in-progress, completed) are required",
      });
    }

    const project = await Project.findOne({
      _id: projectId,
      trainerId: req.user.userId,
    });
    if (!project) {
      return res.status(404).json({
        success: false,
        message: "Project not found or not assigned to you",
      });
    }

    project.status = status.toLowerCase();
    await project.save();

    return res.status(200).json({
      success: true,
      message: `Project marked as ${project.status}`,
      project,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getTrainerDailyTasks = async (req, res) => {
  try {
    const trainerId = req.user.userId;
    const filter = { trainerId };
    if (req.query.frequency !== undefined) {
      const frequency =
        typeof req.query.frequency === "string"
          ? req.query.frequency.toLowerCase()
          : "";
      if (!["daily", "weekly"].includes(frequency)) {
        return res.status(400).json({
          success: false,
          message: "frequency must be daily or weekly",
        });
      }
      filter.frequency = frequency;
    }

    const tasks = await Task.find(filter)
      .populate("projectId", "projectName deadline")
      .populate("activeClientId", "clientName projectName")
      .populate("employeeId", "name email designation department profilePhoto")
      .populate("submissions.employeeId", "name email")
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

const getTrainerTaskSubmissions = async (req, res) => {
  try {
    const tasks = await Task.find({
      trainerId: req.user.userId,
      "submissions.0": { $exists: true },
    })
      .populate("activeClientId", "clientName projectName monthYear")
      .populate("submissions.employeeId", "name email designation profilePhoto")
      .sort({ updatedAt: -1 });

    const submissions = tasks
      .flatMap((task) =>
        task.submissions.map((submission) => ({
          submissionId: submission._id,
          taskId: task._id,
          title: submission.title || task.title,
          projectName: task.projectName,
          activeClient: task.activeClientId,
          employee: submission.employeeId,
          description: submission.description,
          imageUrl: submission.imageUrl,
          imageUrls: submission.imageUrls,
          submittedAt: submission.submittedAt,
          reviewStatus: submission.reviewStatus,
          reviewedAt: submission.reviewedAt,
          reviewComment: submission.reviewComment,
          deadline: task.dueDate,
          taskStatus: task.status,
        })),
      )
      .sort(
        (first, second) =>
          new Date(second.submittedAt).getTime() -
          new Date(first.submittedAt).getTime(),
      );

    return res.status(200).json({
      success: true,
      total: submissions.length,
      submissions,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const reviewTaskSubmission = async (req, res) => {
  try {
    const { submissionId } = req.params;
    const { status, comment } = req.body;

    if (!mongoose.isValidObjectId(submissionId)) {
      return res.status(400).json({
        success: false,
        message: "Valid submissionId is required",
      });
    }

    const reviewStatuses = {
      accepted: "Accepted",
      rejected: "Rejected",
    };
    const normalizedStatus =
      typeof status === "string" ? status.toLowerCase() : "";
    if (!reviewStatuses[normalizedStatus]) {
      return res.status(400).json({
        success: false,
        message: "status must be Accepted or Rejected",
      });
    }

    if (comment !== undefined && typeof comment !== "string") {
      return res.status(400).json({
        success: false,
        message: "comment must be a string",
      });
    }

    const task = await Task.findOne({
      trainerId: req.user.userId,
      "submissions._id": submissionId,
    });
    if (!task) {
      return res.status(404).json({
        success: false,
        message: "Submission not found on your assigned tasks",
      });
    }

    const submission = task.submissions.id(submissionId);
    if (!submission) {
      return res.status(404).json({
        success: false,
        message: "Submission not found",
      });
    }
    if (submission.reviewStatus !== "Pending") {
      return res.status(409).json({
        success: false,
        message: "Only pending submissions can be reviewed",
      });
    }

    submission.reviewStatus = reviewStatuses[normalizedStatus];
    submission.reviewedAt = new Date();
    submission.reviewedBy = req.user.userId;
    submission.reviewComment = comment ? comment.trim() : "";
    if (submission.reviewStatus === "Accepted") {
      task.status = "Completed";
    } else {
      task.status = "Rejected";
    }
    await task.save();

    const updatedTask = await Task.findById(task._id)
      .populate("activeClientId", "clientName projectName monthYear")
      .populate("employeeId", "name email")
      .populate("submissions.employeeId", "name email")
      .populate("submissions.reviewedBy", "name email");
    const updatedSubmission = updatedTask.submissions.id(submissionId);

    return res.status(200).json({
      success: true,
      message: `Submission ${submission.reviewStatus.toLowerCase()} successfully`,
      data: {
        taskId: updatedTask._id,
        title: updatedTask.title,
        submission: updatedSubmission,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const assignTaskToEmployee = async (req, res) => {
  try {
    const { taskId } = req.params;
    const { employeeId } = req.body || {};

    if (
      !mongoose.isValidObjectId(taskId) ||
      !mongoose.isValidObjectId(employeeId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Valid taskId and employeeId are required",
      });
    }

    const task = await Task.findOne({
      _id: taskId,
      trainerId: req.user.userId,
    });
    if (!task) {
      return res.status(404).json({
        success: false,
        message: "Task not found or not assigned to you",
      });
    }

    const employee = await User.findOne({
      _id: employeeId,
      role: "employee",
      isActive: { $ne: false },
    });
    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Selected employee not found",
      });
    }

    const wasAlreadyAssigned =
      task.employeeId && task.employeeId.toString() === employee._id.toString();
    task.employeeId = employee._id;
    await task.save();

    if (!wasAlreadyAssigned) {
      try {
        await createTaskAssignmentNotification(task, employee._id, req.user.userId);
      } catch (error) {
        return res.status(500).json({
          success: false,
          message:
            "Task was assigned, but the employee notification could not be saved",
          details: error.message,
        });
      }
    }

    const assignedTask = await Task.findById(task._id)
      .populate("activeClientId", "clientName projectName")
      .populate("trainerId", "name email")
      .populate("employeeId", "name email designation department profilePhoto")
      .populate("assignedBy", "name email role");

    return res.status(200).json({
      success: true,
      message: "Task assigned to employee successfully",
      data: assignedTask,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const updateTaskStatus = async (req, res) => {
  try {
    const { taskId } = req.params;
    const { status } = req.body;

    const statuses = {
      pending: "Pending",
      "in-progress": "In Progress",
      completed: "Completed",
    };
    const normalizedStatus =
      typeof status === "string" ? status.toLowerCase() : "";
    if (!statuses[normalizedStatus]) {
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

    task.status = statuses[normalizedStatus];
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
  getTrainerProjectOnboardingSummary,
  getTrainerProfile,
  getTrainerProjects,
  getTrainerClientProjects,
  assignClientProjectToEmployee,
  getTrainerClientProjectAssignments,
  getClientProjectAssignmentTasks,
  getClientProjectAssignmentEmployees,
  getEmployeeClientProjectTaskUploads,
  getTrainerEmployeeDailyProjectTasks,
  deleteEmployeeClientProjectTaskUpload,
  createTrainerProject,
  createTrainerTask,
  getTrainerProductivity,
  getTrainerProjectProductivityEmployees,
  getTrainerEmployeeProjectProductivity,
  getEmployeesList,
  assignProjectToEmployees,
  updateTrainerProjectStatus,
  getTrainerDailyTasks,
  getTrainerTaskSubmissions,
  reviewTaskSubmission,
  assignTaskToEmployee,
  updateTaskStatus,
};
