const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/user.model");
const Leave = require("../models/leave.model");
const Task = require("../models/task.model");
const Project = require("../models/project.model");
const ClientProjectAssignment = require("../models/clientProjectAssignment.model");
const EmployeeProjectTask = require("../models/employeeProjectTask.model");
const Salary = require("../models/salary");
const { hasScreenshot } = require("../utils/roles");
const { syncProjectProgress } = require("../utils/projectProgress");
const { uploadToCloudinary } = require("../config/cloudinary");
const {
  getCasualLeaveQuota,
  getLeaveDaysInMonth,
  isCasualLeaveType,
} = require("../utils/casualLeaveQuota");
const {
  getProjectUploadProductivity,
} = require("../utils/projectUploadProductivity");

const getIndiaDate = () => {
  const dateParts = {};
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  for (const part of parts) {
    if (part.type !== "literal") {
      dateParts[part.type] = part.value;
    }
  }

  return `${dateParts.year}-${dateParts.month}-${dateParts.day}`;
};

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

const getEmployeeTaskSubmissions = async (req, res) => {
  try {
    const requestedDate = req.query.date;
    const submissionDate =
      requestedDate === undefined ? getIndiaDate() : requestedDate;

    if (!isValidDateOnly(submissionDate)) {
      return res.status(400).json({
        success: false,
        message: "date must be a valid YYYY-MM-DD date",
      });
    }
    const startDate = new Date(`${submissionDate}T00:00:00+05:30`);
    const endDate = new Date(startDate.getTime() + 24 * 60 * 60 * 1000);
    const tasks = await Task.find({
      submissions: {
        $elemMatch: {
          employeeId: req.user.userId,
          submittedAt: { $gte: startDate, $lt: endDate },
        },
      },
    })
      .populate("activeClientId", "clientName projectName monthYear")
      .populate("trainerId", "name email")
      .populate("submissions.employeeId", "name email")
      .sort({ updatedAt: -1 });

    const submissions = [];
    for (const task of tasks) {
      for (const submission of task.submissions) {
        const submitterId =
          submission.employeeId && submission.employeeId._id
            ? submission.employeeId._id.toString()
            : submission.employeeId.toString();
        const submittedAt = new Date(submission.submittedAt);

        if (
          submitterId !== req.user.userId ||
          submittedAt < startDate ||
          submittedAt >= endDate
        ) {
          continue;
        }

        submissions.push({
          submissionId: submission._id,
          taskId: task._id,
          title: submission.title || task.title,
          projectName: task.projectName,
          activeClient: task.activeClientId,
          trainer: task.trainerId,
          description: submission.description,
          imageUrl: submission.imageUrl,
          imageUrls: submission.imageUrls,
          submittedAt: submission.submittedAt,
          reviewStatus: submission.reviewStatus,
          reviewedAt: submission.reviewedAt,
          reviewComment: submission.reviewComment,
          deadline: task.dueDate,
          taskStatus: task.status,
        });
      }
    }

    submissions.sort(
      (first, second) =>
        new Date(second.submittedAt).getTime() -
        new Date(first.submittedAt).getTime(),
    );

    return res.status(200).json({
      success: true,
      date: submissionDate,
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

const loginEmployee = async (req, res) => {
  try {
    const { email, password } = req.body || {};

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Email and password are required",
      });
    }

    const employee = await User.findOne({ email });
    if (!employee) {
      return res.status(401).json({
        success: false,
        message: "Invalid credentials",
      });
    }

    const isMatch = await bcrypt.compare(password, employee.password);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: "Invalid credentials",
      });
    }

    if (employee.role !== "employee") {
      return res.status(403).json({
        success: false,
        message: "Access denied. Only employees can login",
      });
    }

    const token = jwt.sign(
      { userId: employee._id, role: employee.role },
      process.env.JWT_SECRET || "fallback_secret_key",
      { expiresIn: "7d" },
    );

    res.status(200).json({
      success: true,
      message: "Login successful",
      token,
      employee: {
        id: employee._id,
        name: employee.name,
        email: employee.email,
        role: employee.role,
        designation: employee.designation,
        department: employee.department,
        profilePhoto: employee.profilePhoto,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getEmployeeDashboard = async (req, res) => {
  try {
    const today = getIndiaDate();
    const startOfToday = new Date(`${today}T00:00:00+05:30`);
    const startOfTomorrow = new Date(startOfToday.getTime() + 24 * 60 * 60 * 1000);
    const employeeId = req.user.userId;
    const [employee, tasks, productivityEntries] = await Promise.all([
      User.findById(employeeId).select("-password"),
      Task.find({ employeeId, trainerId: { $ne: null } })
        .populate("projectId", "projectName deadline")
        .populate("trainerId", "name email")
        .populate("submissions.reviewedBy", "name email")
        .sort({ createdAt: -1 }),
      getProjectUploadProductivity({ employeeId }),
    ]);
    const projectUploadProductivity = productivityEntries[0];

    const tasksAssignedToday = tasks.filter(
      (task) =>
        task.createdAt >= startOfToday && task.createdAt < startOfTomorrow,
    ).length;
    const reviewCounts = {
      approvedTasks: 0,
      pendingTasks: 0,
      rejectedTasks: 0,
      awaitingSubmissionTasks: 0,
    };
    for (const task of tasks) {
      const latestSubmission = task.submissions
        .filter(
          (submission) =>
            submission.employeeId.toString() === employeeId,
        )
        .reduce(
          (latest, submission) =>
            !latest ||
            new Date(submission.submittedAt) > new Date(latest.submittedAt)
              ? submission
              : latest,
          null,
        );
      if (!latestSubmission) {
        reviewCounts.awaitingSubmissionTasks += 1;
      } else if (latestSubmission.reviewStatus === "Accepted") {
        reviewCounts.approvedTasks += 1;
      } else if (latestSubmission.reviewStatus === "Pending") {
        reviewCounts.pendingTasks += 1;
      } else if (latestSubmission.reviewStatus === "Rejected") {
        reviewCounts.rejectedTasks += 1;
      }
    }

    res.status(200).json({
      success: true,
      profile: employee,
      message: "Welcome to Employee dashboard",
      stats: {
        tasksAssignedToday,
        totalAssignedTasks: tasks.length,
        ...reviewCounts,
        productivity:
          tasks.length === 0
            ? 0
            : Math.round(
                (reviewCounts.approvedTasks / tasks.length) * 100,
              ),
        projectUploadProductivity,
      },
      tasks,
      dailyTasks: tasks.filter((task) => task.frequency === "daily"),
      weeklyTasks: tasks.filter((task) => task.frequency === "weekly"),
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getEmployeeProjectUploadProductivity = async (req, res) => {
  try {
    const [productivity] = await getProjectUploadProductivity({
      employeeId: req.user.userId,
    });

    return res.status(200).json({
      success: true,
      data: productivity,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getEmployeeProfile = async (req, res) => {
  try {
    const employee = await User.findById(req.user.userId).select("-password");
    res.status(200).json({
      success: true,
      data: employee,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getMySalary = async (req, res) => {
  try {
    const salaryRecord = await Salary.findOne({ userId: req.user.userId });

    if (
      !salaryRecord ||
      salaryRecord.amount === undefined ||
      salaryRecord.amount === null
    ) {
      return res.status(200).json({
        success: true,
        hasSalary: false,
        message: "No salary found",
        data: null,
      });
    }

    const gross = Number(salaryRecord.amount);
    const epf = Math.round(gross * 0.05);
    const tax = Math.round(gross * 0.03);
    const totalDeductions = epf + tax;
    const inHand = gross - totalDeductions;

    return res.status(200).json({
      success: true,
      hasSalary: true,
      message: "Salary fetched successfully",
      data: {
        amount: gross,
        formattedAmount: `₹ ${gross.toLocaleString("en-IN")}`,
        inHand: inHand,
        formattedInHand: `₹ ${inHand.toLocaleString("en-IN")}`,
        epf: epf,
        tax: tax,
        totalDeductions: totalDeductions,
        formattedDeductions: `₹ ${totalDeductions.toLocaleString("en-IN")}`,
        updatedAt: salaryRecord.updatedAt,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const applyLeave = async (req, res) => {
  try {
    const { leaveType, startDate, endDate, reason } = req.body;

    if (
      typeof leaveType !== "string" ||
      !leaveType.trim() ||
      typeof reason !== "string" ||
      !reason.trim() ||
      !isValidDateOnly(startDate) ||
      !isValidDateOnly(endDate)
    ) {
      return res.status(400).json({
        success: false,
        message:
          "leaveType, reason, and valid startDate/endDate (YYYY-MM-DD) are required",
      });
    }

    if (startDate > endDate) {
      return res.status(400).json({
        success: false,
        message: "startDate cannot be greater than endDate",
      });
    }

    const normalizedLeaveType = isCasualLeaveType(leaveType)
      ? "Casual Leave"
      : leaveType.trim();

    if (normalizedLeaveType === "Casual Leave") {
      if (startDate !== endDate) {
        return res.status(400).json({
          success: false,
          message: "Each Casual Leave request must be for one day",
        });
      }

      const [year, month] = startDate.split("-").map(Number);
      const nextMonthStart = new Date(Date.UTC(year, month, 1));
      const [employee, casualLeaveHistory] = await Promise.all([
        User.findById(req.user.userId).select("createdAt").lean(),
        Leave.find({
          employeeId: req.user.userId,
          startDate: { $lt: nextMonthStart },
        }).lean(),
      ]);

      if (!employee) {
        return res.status(404).json({
          success: false,
          message: "Employee not found",
        });
      }

      const leaveQuota = getCasualLeaveQuota(
        casualLeaveHistory,
        year,
        month - 1,
        employee.createdAt,
      );
      const duplicateDate = casualLeaveHistory.some(
        (leave) =>
          isCasualLeaveType(leave.leaveType) &&
          ["pending", "approved"].includes(leave.status) &&
          getLeaveDaysInMonth(leave, year, month - 1).includes(
            Number(startDate.slice(-2)),
          ),
      );

      if (duplicateDate) {
        return res.status(409).json({
          success: false,
          message: "A Casual Leave request already exists for this date",
          leaveQuota,
        });
      }

      if (leaveQuota.casualLeaveRemaining < 1) {
        return res.status(409).json({
          success: false,
          message: "No Casual Leave balance is available for this month",
          leaveQuota,
        });
      }

      const newLeave = await Leave.create({
        employeeId: req.user.userId,
        leaveType: normalizedLeaveType,
        startDate: new Date(`${startDate}T00:00:00.000Z`),
        endDate: new Date(`${endDate}T00:00:00.000Z`),
        reason: reason.trim(),
        status: "pending",
      });

      const updatedLeaveQuota = getCasualLeaveQuota(
        [...casualLeaveHistory, newLeave],
        year,
        month - 1,
        employee.createdAt,
      );

      return res.status(201).json({
        success: true,
        message: "Leave application submitted successfully. Status: PENDING",
        leave: newLeave,
        leaveQuota: updatedLeaveQuota,
      });
    }

    const newLeave = await Leave.create({
      employeeId: req.user.userId,
      leaveType: normalizedLeaveType,
      startDate: new Date(`${startDate}T00:00:00.000Z`),
      endDate: new Date(`${endDate}T00:00:00.000Z`),
      reason: reason.trim(),
      status: "pending",
    });

    res.status(201).json({
      success: true,
      message: "Leave application submitted successfully. Status: PENDING",
      leave: newLeave,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getMyLeaves = async (req, res) => {
  try {
    const [leaves, employee] = await Promise.all([
      Leave.find({ employeeId: req.user.userId })
        .populate("reviewedBy", "name email role")
        .sort({ createdAt: -1 }),
      User.findById(req.user.userId).select("createdAt").lean(),
    ]);

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found",
      });
    }

    const [year, month] = getIndiaDate()
      .split("-")
      .slice(0, 2)
      .map(Number);
    const leaveQuota = getCasualLeaveQuota(
      leaves,
      year,
      month - 1,
      employee.createdAt,
    );

    res.set("Cache-Control", "no-store");
    res.status(200).json({
      success: true,
      total: leaves.length,
      leaveQuota: {
        month: `${year}-${String(month).padStart(2, "0")}`,
        ...leaveQuota,
      },
      leaves,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const uploadTask = async (req, res) => {
  try {
    const { taskId, title, description } = req.body;

    if (
      !mongoose.isValidObjectId(taskId) ||
      typeof description !== "string" ||
      !description.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "A valid taskId and daily work description are required",
      });
    }

    const task = await Task.findOne({
      _id: taskId,
      employeeId: req.user.userId,
      trainerId: { $ne: null },
    });

    if (!task) {
      return res.status(404).json({
        success: false,
        message: "Assigned task not found",
      });
    }

    const hasPendingSubmission = task.submissions.some(
      (submission) =>
        submission.employeeId.toString() === req.user.userId &&
        submission.reviewStatus === "Pending",
    );
    if (hasPendingSubmission) {
      return res.status(409).json({
        success: false,
        message: "This task already has a submission awaiting trainer review",
      });
    }
    if (task.status === "Completed") {
      return res.status(409).json({
        success: false,
        message: "This task has already been approved",
      });
    }

    const uploadedFiles = [
      ...(req.files?.screenshot || []),
      ...(req.files?.image || []),
    ];
    if (!hasScreenshot(uploadedFiles)) {
      return res.status(400).json({
        success: false,
        message: "Attach a screenshot to submit this task",
      });
    }
    const imageUrls = await Promise.all(
      uploadedFiles.map((file) =>
        uploadToCloudinary(file.buffer, "employee_task_submissions"),
      ),
    );

    task.submissions.push({
      employeeId: req.user.userId,
      title:
        typeof title === "string" && title.trim()
          ? title.trim()
          : task.title,
      description: description.trim(),
      imageUrl: imageUrls[0] || "",
      imageUrls,
    });
    task.status = "Under Review";
    await task.save();

    const updatedTask = await Task.findById(task._id)
      .populate("activeClientId", "clientName projectName monthYear")
      .populate("trainerId", "name email")
      .populate("employeeId", "name email")
      .populate("submissions.employeeId", "name email");

    res.status(201).json({
      success: true,
      message: "Work submitted for trainer approval",
      task: updatedTask,
      submission: updatedTask.submissions[updatedTask.submissions.length - 1],
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const uploadClientProjectTask = async (req, res) => {
  try {
    const { assignmentId } = req.params;
    const { title, description } = req.body || {};

    if (
      !mongoose.isValidObjectId(assignmentId) ||
      typeof title !== "string" ||
      !title.trim() ||
      typeof description !== "string" ||
      !description.trim()
    ) {
      return res.status(400).json({
        success: false,
        message:
          "A valid assignmentId, non-empty title, and non-empty description are required",
      });
    }

    const assignment = await ClientProjectAssignment.findOne({
      _id: assignmentId,
      employeeId: req.user.userId,
    });
    if (!assignment) {
      return res.status(404).json({
        success: false,
        message: "Assigned client project not found",
      });
    }

    if (!hasScreenshot(req.files?.screenshot)) {
      return res.status(400).json({
        success: false,
        message: "Attach a screenshot to upload this task",
      });
    }
    const screenshotUrls = await Promise.all(
      (req.files?.screenshot || []).map((file) =>
        uploadToCloudinary(file.buffer, "employee_client_project_tasks"),
      ),
    );

    const task = await EmployeeProjectTask.create({
      assignmentId: assignment._id,
      clientProjectId: assignment.clientProjectId,
      employeeId: assignment.employeeId,
      trainerId: assignment.trainerId,
      title: title.trim(),
      description: description.trim(),
      screenshotUrl: screenshotUrls[0] || "",
      screenshotUrls,
    });

    // The task is saved; a progress failure must not make the upload fail.
    await syncProjectProgress(assignment.clientProjectId).catch((error) =>
      console.error("Project progress update failed:", error.message),
    );

    return res.status(201).json({
      success: true,
      message: "Project task uploaded successfully",
      data: task,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getMyClientProjectTasks = async (req, res) => {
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
      employeeId: req.user.userId,
    });
    if (!assignment) {
      return res.status(404).json({
        success: false,
        message: "Assigned client project not found",
      });
    }

    const tasks = await EmployeeProjectTask.find({
      assignmentId: assignment._id,
      employeeId: req.user.userId,
    })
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

const getMyTasks = async (req, res) => {
  try {
    const filter = {
      employeeId: req.user.userId,
      trainerId: { $ne: null },
    };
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
      .populate("activeClientId", "clientName projectName monthYear")
      .populate("projectId", "projectName deadline")
      .populate("trainerId", "name email designation profilePhoto")
      .populate("assignedBy", "name email role")
      .populate("submissions.employeeId", "name email")
      .populate("submissions.reviewedBy", "name email")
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

const getMyProjects = async (req, res) => {
  try {
    const projects = await Project.find({
      assignedEmployees: req.user.userId,
    })
      .populate("trainerId", "name email designation profilePhoto")
      .sort({ createdAt: -1 });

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

const getMyClientProjects = async (req, res) => {
  try {
    const assignments = await ClientProjectAssignment.find({
      employeeId: req.user.userId,
    })
      .populate("clientProjectId", "clientName projectName completionPercentage")
      .populate("employeeId", "name email designation department profilePhoto")
      .populate("trainerId", "name email designation profilePhoto")
      .sort({ createdAt: -1 })
      .lean();

    const clientProjectIds = assignments
      .map((assignment) => assignment.clientProjectId?._id)
      .filter(Boolean);
    const teammateAssignments = clientProjectIds.length
      ? await ClientProjectAssignment.find({
          clientProjectId: { $in: clientProjectIds },
          employeeId: { $ne: req.user.userId },
        })
          .select("clientProjectId employeeId")
          .populate(
            "employeeId",
            "name email designation department profilePhoto",
          )
          .lean()
      : [];

    const teammatesByProject = new Map();
    for (const assignment of teammateAssignments) {
      if (!assignment.employeeId) {
        continue;
      }

      const projectId = assignment.clientProjectId.toString();
      const teammates = teammatesByProject.get(projectId) || [];
      teammates.push(assignment.employeeId);
      teammatesByProject.set(projectId, teammates);
    }

    const projectsWithTeam = assignments.map((assignment) => {
      const projectId = assignment.clientProjectId._id.toString();
      const teamMembers = teammatesByProject.get(projectId) || [];
      return {
        ...assignment,
        teamMembers,
        teamSize: teamMembers.length + 1,
      };
    });

    return res.status(200).json({
      success: true,
      total: projectsWithTeam.length,
      totalProjects: projectsWithTeam.length,
      assignments: projectsWithTeam,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

module.exports = {
  loginEmployee,
  getEmployeeTaskSubmissions,
  getEmployeeDashboard,
  getEmployeeProjectUploadProductivity,
  getEmployeeProfile,
  getMySalary,
  applyLeave,
  getMyLeaves,
  uploadTask,
  uploadClientProjectTask,
  getMyClientProjectTasks,
  getMyTasks,
  getMyProjects,
  getMyClientProjects,
};
