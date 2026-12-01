const mongoose = require("mongoose");
const MeetingCoordinatorTask = require("../models/meetingCoordinatorTask.model");
const LeadGeneratorTask = require("../models/leadGeneratorTask.model");
const Salary = require("../models/salary");
const User = require("../models/user.model");
const { uploadToCloudinary } = require("../config/cloudinary");

const leadMeetingStatuses = [
  "in_discussion",
  "rejected",
  "successful",
];
const leadMeetingStatusFilters = ["pending", ...leadMeetingStatuses];

const getCurrentIndiaMonth = () => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const values = {};
  for (const part of parts) {
    if (part.type !== "literal") {
      values[part.type] = part.value;
    }
  }
  return `${values.year}-${values.month}`;
};

const isValidMonth = (month) => {
  if (typeof month !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    return false;
  }
  const year = Number(month.slice(0, 4));
  return year >= 1900 && year <= 9999;
};

const isValidDateOnly = (date) => {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return false;
  }
  const parsed = new Date(`${date}T00:00:00.000Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === date
  );
};

const getSalarySummary = (salaryRecord) => {
  if (!salaryRecord) {
    return {
      hasSalary: false,
      amount: null,
      formattedAmount: null,
      inHand: null,
      formattedInHand: null,
      epf: null,
      tax: null,
      totalDeductions: null,
      formattedDeductions: null,
      updatedAt: null,
    };
  }

  const amount = Number(salaryRecord.amount);
  const epf = Math.round(amount * 0.05);
  const tax = Math.round(amount * 0.03);
  const totalDeductions = epf + tax;
  const inHand = amount - totalDeductions;

  return {
    hasSalary: true,
    amount,
    formattedAmount: `₹ ${amount.toLocaleString("en-IN")}`,
    inHand,
    formattedInHand: `₹ ${inHand.toLocaleString("en-IN")}`,
    epf,
    tax,
    totalDeductions,
    formattedDeductions: `₹ ${totalDeductions.toLocaleString("en-IN")}`,
    updatedAt: salaryRecord.updatedAt,
  };
};

const getMeetingCoordinatorDashboard = async (req, res) => {
  try {
    const month =
      req.query.month === undefined
        ? getCurrentIndiaMonth()
        : req.query.month;
    if (!isValidMonth(month)) {
      return res.status(400).json({
        success: false,
        message: "month must be in YYYY-MM format",
      });
    }

    const monthStart = `${month}-01`;
    const [profile, salaryRecord, totalTasks, approvedTasks, pendingTasks, rejectedTasks, recentTasks] =
      await Promise.all([
        User.findOne({
          _id: req.user.userId,
          role: "meeting_coordinator",
        })
          .select("name email role phone designation department profilePhoto")
          .lean(),
        Salary.findOne({ userId: req.user.userId }).lean(),
        MeetingCoordinatorTask.countDocuments({
          coordinatorId: req.user.userId,
          taskDate: { $gte: monthStart, $lte: `${month}-31` },
        }),
        MeetingCoordinatorTask.countDocuments({
          coordinatorId: req.user.userId,
          taskDate: { $gte: monthStart, $lte: `${month}-31` },
          status: "approved",
        }),
        MeetingCoordinatorTask.countDocuments({
          coordinatorId: req.user.userId,
          taskDate: { $gte: monthStart, $lte: `${month}-31` },
          status: "pending",
        }),
        MeetingCoordinatorTask.countDocuments({
          coordinatorId: req.user.userId,
          taskDate: { $gte: monthStart, $lte: `${month}-31` },
          status: "rejected",
        }),
        MeetingCoordinatorTask.find({
          coordinatorId: req.user.userId,
          taskDate: { $gte: monthStart, $lte: `${month}-31` },
        })
          .populate("reviewedBy", "name email role")
          .sort({ taskDate: -1, createdAt: -1 })
          .limit(10)
          .lean(),
      ]);

    if (!profile) {
      return res.status(404).json({
        success: false,
        message: "Meeting coordinator profile not found",
      });
    }

    return res.status(200).json({
      success: true,
      month,
      profile,
      salary: getSalarySummary(salaryRecord),
      productivity: {
        totalTasks,
        approvedTasks,
        pendingTasks,
        rejectedTasks,
        successRate:
          totalTasks === 0
            ? 0
            : Math.round((approvedTasks / totalTasks) * 100),
      },
      recentTasks,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getMeetingCoordinatorTasks = async (req, res) => {
  try {
    const filter = { coordinatorId: req.user.userId };
    if (req.query.month !== undefined) {
      if (!isValidMonth(req.query.month)) {
        return res.status(400).json({
          success: false,
          message: "month must be in YYYY-MM format",
        });
      }
      filter.taskDate = {
        $gte: `${req.query.month}-01`,
        $lte: `${req.query.month}-31`,
      };
    }
    if (req.query.status !== undefined) {
      const status = String(req.query.status).toLowerCase();
      if (!["pending", "approved", "rejected"].includes(status)) {
        return res.status(400).json({
          success: false,
          message: "status must be pending, approved, or rejected",
        });
      }
      filter.status = status;
    }

    const tasks = await MeetingCoordinatorTask.find(filter)
      .populate("reviewedBy", "name email role")
      .sort({ taskDate: -1, createdAt: -1 })
      .lean();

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

const getMeetingCoordinatorTaskSummary = async (req, res) => {
  try {
    const month =
      req.query.month === undefined
        ? getCurrentIndiaMonth()
        : req.query.month;
    if (!isValidMonth(month)) {
      return res.status(400).json({
        success: false,
        message: "month must be in YYYY-MM format",
      });
    }

    const tasks = await MeetingCoordinatorTask.find({
      coordinatorId: req.user.userId,
      taskDate: { $gte: `${month}-01`, $lte: `${month}-31` },
    })
      .populate("reviewedBy", "name email role")
      .sort({ taskDate: -1, createdAt: -1 })
      .lean();

    const summary = {
      totalTasks: tasks.length,
      pendingTasks: 0,
      approvedTasks: 0,
      rejectedTasks: 0,
    };
    const tasksByDate = new Map();

    for (const task of tasks) {
      const statusKey = `${task.status}Tasks`;
      summary[statusKey] += 1;

      const dailySummary = tasksByDate.get(task.taskDate) || {
        date: task.taskDate,
        totalTasks: 0,
        pendingTasks: 0,
        approvedTasks: 0,
        rejectedTasks: 0,
        tasks: [],
      };
      dailySummary.totalTasks += 1;
      dailySummary[statusKey] += 1;
      dailySummary.tasks.push(task);
      tasksByDate.set(task.taskDate, dailySummary);
    }

    return res.status(200).json({
      success: true,
      month,
      summary: {
        ...summary,
        successRate:
          summary.totalTasks === 0
            ? 0
            : Math.round(
                (summary.approvedTasks / summary.totalTasks) * 100,
              ),
      },
      dates: Array.from(tasksByDate.values()),
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getApprovedLeadGeneratorLeads = async (req, res) => {
  try {
    const filter = {};
    if (req.query.month !== undefined) {
      if (!isValidMonth(req.query.month)) {
        return res.status(400).json({
          success: false,
          message: "month must be in YYYY-MM format",
        });
      }
      filter.taskDate = {
        $gte: `${req.query.month}-01`,
        $lte: `${req.query.month}-31`,
      };
    }
    if (req.query.status !== undefined) {
      const status = String(req.query.status).toLowerCase();
      if (!["pending", "approved", "rejected"].includes(status)) {
        return res.status(400).json({
          success: false,
          message: "status must be pending, approved, or rejected",
        });
      }
      filter.status = status;
    }
    if (req.query.meetingStatus !== undefined) {
      const meetingStatus = String(req.query.meetingStatus).toLowerCase();
      if (!leadMeetingStatusFilters.includes(meetingStatus)) {
        return res.status(400).json({
          success: false,
          message:
            "meetingStatus must be pending, in_discussion, rejected, or successful",
        });
      }
      if (meetingStatus === "pending") {
        filter.$or = [
          { meetingStatus: "pending" },
          { meetingStatus: null },
          { meetingStatus: { $exists: false } },
        ];
      } else {
        filter.meetingStatus = meetingStatus;
      }
    }

    const leads = await LeadGeneratorTask.find(filter)
      .populate("leadGeneratorId", "name email phone")
      .populate("reviewedBy", "name email role")
      .populate("meetingStatusUpdatedBy", "name email role")
      .sort({ taskDate: -1, createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      total: leads.length,
      leads: leads.map((lead) => ({
        ...lead,
        meetingStatus: lead.meetingStatus || "pending",
        meetingStatusScreenshotUrl: lead.meetingStatusScreenshotUrl || null,
        meetingStatusUpdatedAt: lead.meetingStatusUpdatedAt || null,
        meetingStatusUpdatedBy: lead.meetingStatusUpdatedBy || null,
      })),
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getMeetingCoordinatorLeadGeneratorSubmissions = async (req, res) => {
  try {
    const filter = {};
    if (req.query.month !== undefined) {
      if (!isValidMonth(req.query.month)) {
        return res.status(400).json({
          success: false,
          message: "month must be in YYYY-MM format",
        });
      }
      filter.taskDate = {
        $gte: `${req.query.month}-01`,
        $lte: `${req.query.month}-31`,
      };
    }
    if (req.query.status !== undefined) {
      const status = String(req.query.status).toLowerCase();
      if (!["pending", "approved", "rejected"].includes(status)) {
        return res.status(400).json({
          success: false,
          message: "status must be pending, approved, or rejected",
        });
      }
      filter.status = status;
    }

    const submissions = await LeadGeneratorTask.find(filter)
      .select(
        "leadGeneratorId taskDate title description screenshotUrl status reviewedBy reviewedAt reviewComment meetingStatus meetingStatusScreenshotUrl meetingStatusUpdatedBy meetingStatusUpdatedAt createdAt updatedAt",
      )
      .populate("leadGeneratorId", "name email phone")
      .populate("reviewedBy", "name email role")
      .populate("meetingStatusUpdatedBy", "name email role")
      .sort({ taskDate: -1, createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      total: submissions.length,
      submissions: submissions.map((submission) => ({
        ...submission,
        meetingStatus:
          submission.status === "approved"
            ? submission.meetingStatus || "pending"
            : null,
        meetingStatusScreenshotUrl:
          submission.status === "approved"
            ? submission.meetingStatusScreenshotUrl || null
            : null,
      })),
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const updateApprovedLeadMeetingStatus = async (req, res) => {
  try {
    const { leadId } = req.params;
    const { meetingStatus } = req.body || {};
    const normalizedStatus =
      typeof meetingStatus === "string" ? meetingStatus.toLowerCase() : "";

    if (!mongoose.isValidObjectId(leadId)) {
      return res.status(400).json({
        success: false,
        message: "A valid leadId is required",
      });
    }
    if (!leadMeetingStatuses.includes(normalizedStatus)) {
      return res.status(400).json({
        success: false,
        message: "meetingStatus must be in_discussion, rejected, or successful",
      });
    }

    const existingLead = await LeadGeneratorTask.findById(leadId)
      .select("status")
      .lean();
    if (!existingLead) {
      return res.status(404).json({
        success: false,
        message: "Lead Generator submission not found",
      });
    }
    if (existingLead.status !== "approved") {
      return res.status(409).json({
        success: false,
        message: "Only Trainer-approved leads can be updated",
      });
    }

    const screenshotUrl = req.file
      ? await uploadToCloudinary(
          req.file.buffer,
          "lead_generator_meeting_updates",
        )
      : undefined;
    const update = {
      meetingStatus: normalizedStatus,
      meetingStatusUpdatedBy: req.user.userId,
      meetingStatusUpdatedAt: new Date(),
    };
    if (screenshotUrl) {
      update.meetingStatusScreenshotUrl = screenshotUrl;
    }

    const lead = await LeadGeneratorTask.findOneAndUpdate(
      { _id: leadId, status: "approved" },
      { $set: update },
      { new: true, runValidators: true },
    )
      .populate("leadGeneratorId", "name email phone")
      .populate("reviewedBy", "name email role")
      .populate("meetingStatusUpdatedBy", "name email role")
      .lean();

    if (!lead) {
      return res.status(409).json({
        success: false,
        message: "Only Trainer-approved leads can be updated",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Lead meeting status updated successfully",
      data: {
        ...lead,
        meetingStatusScreenshotUrl: lead.meetingStatusScreenshotUrl || null,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const replaceApprovedLeadMeetingScreenshot = async (req, res) => {
  try {
    const { leadId } = req.params;
    if (!mongoose.isValidObjectId(leadId)) {
      return res.status(400).json({
        success: false,
        message: "A valid leadId is required",
      });
    }
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "A screenshot file is required",
      });
    }

    const existingLead = await LeadGeneratorTask.findById(leadId)
      .select("status meetingStatus")
      .lean();
    if (!existingLead) {
      return res.status(404).json({
        success: false,
        message: "Lead Generator submission not found",
      });
    }
    if (existingLead.status !== "approved") {
      return res.status(409).json({
        success: false,
        message: "Only Trainer-approved leads can be updated",
      });
    }
    if (!existingLead.meetingStatus) {
      return res.status(409).json({
        success: false,
        message: "Set a meeting status before uploading its screenshot",
      });
    }

    const screenshotUrl = await uploadToCloudinary(
      req.file.buffer,
      "lead_generator_meeting_updates",
    );
    const lead = await LeadGeneratorTask.findOneAndUpdate(
      {
        _id: leadId,
        status: "approved",
        meetingStatus: existingLead.meetingStatus,
      },
      {
        $set: {
          meetingStatusScreenshotUrl: screenshotUrl,
          meetingStatusUpdatedBy: req.user.userId,
          meetingStatusUpdatedAt: new Date(),
        },
      },
      { new: true, runValidators: true },
    )
      .populate("leadGeneratorId", "name email phone")
      .populate("meetingStatusUpdatedBy", "name email role")
      .lean();

    if (!lead) {
      return res.status(409).json({
        success: false,
        message: "Meeting status changed; refresh the lead and try again",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Meeting status screenshot replaced successfully",
      data: lead,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const removeApprovedLeadMeetingScreenshot = async (req, res) => {
  try {
    const { leadId } = req.params;
    if (!mongoose.isValidObjectId(leadId)) {
      return res.status(400).json({
        success: false,
        message: "A valid leadId is required",
      });
    }

    const existingLead = await LeadGeneratorTask.findById(leadId)
      .select("status meetingStatusScreenshotUrl")
      .lean();
    if (!existingLead) {
      return res.status(404).json({
        success: false,
        message: "Lead Generator submission not found",
      });
    }
    if (existingLead.status !== "approved") {
      return res.status(409).json({
        success: false,
        message: "Only Trainer-approved leads can be updated",
      });
    }
    if (!existingLead.meetingStatusScreenshotUrl) {
      return res.status(404).json({
        success: false,
        message: "Meeting status screenshot not found",
      });
    }

    const lead = await LeadGeneratorTask.findOneAndUpdate(
      {
        _id: leadId,
        status: "approved",
        meetingStatusScreenshotUrl: existingLead.meetingStatusScreenshotUrl,
      },
      {
        $set: {
          meetingStatusScreenshotUrl: null,
          meetingStatusUpdatedBy: req.user.userId,
          meetingStatusUpdatedAt: new Date(),
        },
      },
      { new: true, runValidators: true },
    )
      .populate("leadGeneratorId", "name email phone")
      .populate("meetingStatusUpdatedBy", "name email role")
      .lean();

    if (!lead) {
      return res.status(409).json({
        success: false,
        message: "Meeting status screenshot changed; refresh the lead and try again",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Meeting status screenshot removed successfully",
      data: {
        ...lead,
        meetingStatusScreenshotUrl: null,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const uploadMeetingCoordinatorTask = async (req, res) => {
  try {
    const { taskDate, title, description } = req.body || {};
    if (!isValidDateOnly(taskDate)) {
      return res.status(400).json({
        success: false,
        message: "taskDate must be a valid YYYY-MM-DD date",
      });
    }
    if (typeof title !== "string" || !title.trim()) {
      return res.status(400).json({
        success: false,
        message: "A task title is required",
      });
    }
    if (typeof description !== "string" || !description.trim()) {
      return res.status(400).json({
        success: false,
        message: "A task description is required",
      });
    }
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "A screenshot file is required",
      });
    }

    const screenshotUrl = await uploadToCloudinary(
      req.file.buffer,
      "meeting_coordinator_tasks",
    );
    const task = await MeetingCoordinatorTask.create({
      coordinatorId: req.user.userId,
      taskDate,
      title: title.trim(),
      description: description.trim(),
      screenshotUrl,
    });

    return res.status(201).json({
      success: true,
      message: "Meeting task submitted for trainer approval",
      data: task,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getTrainerMeetingCoordinatorTasks = async (req, res) => {
  try {
    const filter = {};
    if (req.query.coordinatorId !== undefined) {
      if (!mongoose.isValidObjectId(req.query.coordinatorId)) {
        return res.status(400).json({
          success: false,
          message: "coordinatorId must be a valid ID",
        });
      }
      filter.coordinatorId = req.query.coordinatorId;
    }
    if (req.query.month !== undefined) {
      if (!isValidMonth(req.query.month)) {
        return res.status(400).json({
          success: false,
          message: "month must be in YYYY-MM format",
        });
      }
      filter.taskDate = {
        $gte: `${req.query.month}-01`,
        $lte: `${req.query.month}-31`,
      };
    }
    if (req.query.status !== undefined) {
      const status = String(req.query.status).toLowerCase();
      if (!["pending", "approved", "rejected"].includes(status)) {
        return res.status(400).json({
          success: false,
          message: "status must be pending, approved, or rejected",
        });
      }
      filter.status = status;
    }

    const tasks = await MeetingCoordinatorTask.find(filter)
      .populate("coordinatorId", "name email department designation profilePhoto")
      .populate("reviewedBy", "name email role")
      .sort({ taskDate: -1, createdAt: -1 })
      .lean();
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

const reviewMeetingCoordinatorTask = async (req, res) => {
  try {
    const { taskId } = req.params;
    const { status, comment } = req.body || {};
    const normalizedStatus =
      typeof status === "string" ? status.toLowerCase() : "";

    if (!mongoose.isValidObjectId(taskId)) {
      return res.status(400).json({
        success: false,
        message: "A valid taskId is required",
      });
    }
    if (!["approved", "rejected"].includes(normalizedStatus)) {
      return res.status(400).json({
        success: false,
        message: "status must be approved or rejected",
      });
    }
    if (comment !== undefined && typeof comment !== "string") {
      return res.status(400).json({
        success: false,
        message: "comment must be a string",
      });
    }

    const task = await MeetingCoordinatorTask.findOneAndUpdate(
      { _id: taskId, status: "pending" },
      {
        $set: {
          status: normalizedStatus,
          reviewedBy: req.user.userId,
          reviewedAt: new Date(),
          reviewComment: comment ? comment.trim() : "",
        },
      },
      { new: true, runValidators: true },
    )
      .populate(
        "coordinatorId",
        "name email department designation profilePhoto",
      )
      .populate("reviewedBy", "name email role")
      .lean();

    if (!task) {
      const existingTask = await MeetingCoordinatorTask.exists({ _id: taskId });
      return res.status(existingTask ? 409 : 404).json({
        success: false,
        message: existingTask
          ? "This task has already been reviewed"
          : "Meeting coordinator task not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: `Meeting task ${normalizedStatus} successfully`,
      data: task,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const deleteMeetingCoordinatorTask = async (req, res) => {
  try {
    const { taskId } = req.params;
    if (!mongoose.isValidObjectId(taskId)) {
      return res.status(400).json({
        success: false,
        message: "A valid taskId is required",
      });
    }

    const task = await MeetingCoordinatorTask.findByIdAndDelete(taskId)
      .select("_id coordinatorId taskDate title status reviewedBy")
      .lean();
    if (!task) {
      return res.status(404).json({
        success: false,
        message: "Meeting coordinator task not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Meeting coordinator task deleted successfully",
      data: task,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

module.exports = {
  getMeetingCoordinatorDashboard,
  getMeetingCoordinatorTasks,
  getMeetingCoordinatorTaskSummary,
  getApprovedLeadGeneratorLeads,
  getMeetingCoordinatorLeadGeneratorSubmissions,
  updateApprovedLeadMeetingStatus,
  replaceApprovedLeadMeetingScreenshot,
  removeApprovedLeadMeetingScreenshot,
  uploadMeetingCoordinatorTask,
  getTrainerMeetingCoordinatorTasks,
  reviewMeetingCoordinatorTask,
  deleteMeetingCoordinatorTask,
};
