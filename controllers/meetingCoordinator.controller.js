const mongoose = require("mongoose");
const MeetingCoordinatorTask = require("../models/meetingCoordinatorTask.model");
const MeetingCoordinatorSettings = require("../models/meetingCoordinatorSettings.model");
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

const getCurrentIndiaDate = () => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = {};
  for (const part of parts) {
    if (part.type !== "literal") {
      values[part.type] = part.value;
    }
  }
  return `${values.year}-${values.month}-${values.day}`;
};

const TASK_TYPES = MeetingCoordinatorTask.TASK_TYPES;
const TASK_TYPE_CONFIG = {
  email: { label: "Emails", title: "Emails sent", target: 100 },
  one_to_one: {
    label: "One-to-one messages",
    title: "One-to-one messages",
    target: 50,
  },
  meeting_followup: {
    label: "Meeting follow-ups",
    title: "Meeting follow-ups",
    target: null,
  },
};
const MAX_SCREENSHOTS = 30;

// Daily targets are editable by admins and trainers; the defaults above are
// used until someone saves a value.
const getTargets = async () => {
  const settings = await MeetingCoordinatorSettings.findOne({
    key: "default",
  }).lean();
  return Object.fromEntries(
    TASK_TYPES.map((type) => {
      const saved = settings?.targets?.[type];
      return [
        type,
        saved === undefined ? TASK_TYPE_CONFIG[type].target : saved,
      ];
    }),
  );
};

// Older records have a single screenshot and no taskType.
const normalizeTask = (task) => {
  const screenshotUrls =
    Array.isArray(task.screenshotUrls) && task.screenshotUrls.length
      ? task.screenshotUrls
      : task.screenshotUrl
        ? [task.screenshotUrl]
        : [];
  return {
    ...task,
    taskType: task.taskType || "meeting_followup",
    count: task.count || 0,
    screenshotUrls,
  };
};

// Per task type: how many submissions, how many items were reported done and
// how many screenshots back them up. Rejected submissions do not count.
const buildTypeTotals = (targets) =>
  Object.fromEntries(
    TASK_TYPES.map((type) => [
      type,
      {
        label: TASK_TYPE_CONFIG[type].label,
        target: targets[type],
        submissions: 0,
        count: 0,
        screenshots: 0,
      },
    ]),
  );

const addToTypeTotals = (totals, task) => {
  if (task.status === "rejected") return;
  const bucket = totals[task.taskType];
  if (!bucket) return;
  bucket.submissions += 1;
  bucket.count += Number(task.count) || 0;
  bucket.screenshots += task.screenshotUrls.length;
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
      recentTasks: recentTasks.map(normalizeTask),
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
      tasks: tasks.map(normalizeTask),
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

    const targets = await getTargets();
    const tasks = (
      await MeetingCoordinatorTask.find({
        coordinatorId: req.user.userId,
        taskDate: { $gte: `${month}-01`, $lte: `${month}-31` },
      })
        .populate("reviewedBy", "name email role")
        .sort({ taskDate: -1, createdAt: -1 })
        .lean()
    ).map(normalizeTask);

    const summary = {
      totalTasks: tasks.length,
      pendingTasks: 0,
      approvedTasks: 0,
      rejectedTasks: 0,
    };
    const tasksByDate = new Map();
    const monthTypeTotals = buildTypeTotals(targets);

    for (const task of tasks) {
      const statusKey = `${task.status}Tasks`;
      summary[statusKey] += 1;

      const dailySummary = tasksByDate.get(task.taskDate) || {
        date: task.taskDate,
        totalTasks: 0,
        pendingTasks: 0,
        approvedTasks: 0,
        rejectedTasks: 0,
        typeTotals: buildTypeTotals(targets),
        tasks: [],
      };
      dailySummary.totalTasks += 1;
      dailySummary[statusKey] += 1;
      addToTypeTotals(dailySummary.typeTotals, task);
      addToTypeTotals(monthTypeTotals, task);
      dailySummary.tasks.push(task);
      tasksByDate.set(task.taskDate, dailySummary);
    }

    return res.status(200).json({
      success: true,
      month,
      targets,
      typeTotals: monthTypeTotals,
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
    const { taskType, title, description, count } = req.body || {};
    const normalizedType =
      typeof taskType === "string" ? taskType.toLowerCase() : "";
    if (!TASK_TYPES.includes(normalizedType)) {
      return res.status(400).json({
        success: false,
        message: "taskType must be email, one_to_one, or meeting_followup",
      });
    }
    if (title !== undefined && typeof title !== "string") {
      return res.status(400).json({
        success: false,
        message: "title must be a string",
      });
    }
    if (description !== undefined && typeof description !== "string") {
      return res.status(400).json({
        success: false,
        message: "description must be a string",
      });
    }
    let normalizedCount = 0;
    if (count !== undefined && count !== "") {
      normalizedCount = Number(count);
      if (!Number.isInteger(normalizedCount) || normalizedCount < 0) {
        return res.status(400).json({
          success: false,
          message: "count must be a whole number of 0 or more",
        });
      }
    }

    const files = [
      ...(Array.isArray(req.files) ? req.files : []),
      ...(req.file ? [req.file] : []),
    ];
    if (!files.length) {
      return res.status(400).json({
        success: false,
        message: "At least one screenshot is required",
      });
    }
    if (files.some((file) => !String(file.mimetype).startsWith("image/"))) {
      return res.status(400).json({
        success: false,
        message: "Only image screenshots are allowed",
      });
    }
    if (files.length > MAX_SCREENSHOTS) {
      return res.status(400).json({
        success: false,
        message: `You can upload at most ${MAX_SCREENSHOTS} screenshots at a time`,
      });
    }

    const screenshotUrls = await Promise.all(
      files.map((file) =>
        uploadToCloudinary(file.buffer, "meeting_coordinator_tasks"),
      ),
    );
    // The work date is always today (India time); it cannot be back-dated.
    const task = await MeetingCoordinatorTask.create({
      coordinatorId: req.user.userId,
      taskDate: getCurrentIndiaDate(),
      taskType: normalizedType,
      count: normalizedCount,
      title: (title || "").trim() || TASK_TYPE_CONFIG[normalizedType].title,
      description: (description || "").trim(),
      screenshotUrl: screenshotUrls[0],
      screenshotUrls,
    });

    return res.status(201).json({
      success: true,
      message: "Task submitted for trainer approval",
      data: normalizeTask(task.toObject()),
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

    if (req.query.taskType !== undefined && req.query.taskType !== "") {
      const taskType = String(req.query.taskType).toLowerCase();
      if (!TASK_TYPES.includes(taskType)) {
        return res.status(400).json({
          success: false,
          message: "taskType must be email, one_to_one, or meeting_followup",
        });
      }
      filter.taskType =
        taskType === "meeting_followup"
          ? { $in: ["meeting_followup", null] }
          : taskType;
    }
    if (req.query.date !== undefined && req.query.date !== "") {
      if (!isValidDateOnly(req.query.date)) {
        return res.status(400).json({
          success: false,
          message: "date must be a valid YYYY-MM-DD date",
        });
      }
      filter.taskDate = req.query.date;
    }

    const tasks = await MeetingCoordinatorTask.find(filter)
      .populate("coordinatorId", "name email department designation profilePhoto")
      .populate("reviewedBy", "name email role")
      .sort({ taskDate: -1, createdAt: -1 })
      .lean();
    return res.status(200).json({
      success: true,
      total: tasks.length,
      tasks: tasks.map(normalizeTask),
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

// Admin and trainer view: what every coordinator did, day by day and for the
// whole month. Salary is only included for admins.
const getMeetingCoordinatorActivityReport = async (req, res) => {
  try {
    const month =
      req.query.month === undefined || req.query.month === ""
        ? getCurrentIndiaMonth()
        : req.query.month;
    if (!isValidMonth(month)) {
      return res.status(400).json({
        success: false,
        message: "month must be in YYYY-MM format",
      });
    }

    const userFilter = { role: "meeting_coordinator" };
    if (req.query.coordinatorId !== undefined && req.query.coordinatorId !== "") {
      if (!mongoose.isValidObjectId(req.query.coordinatorId)) {
        return res.status(400).json({
          success: false,
          message: "coordinatorId must be a valid ID",
        });
      }
      userFilter._id = req.query.coordinatorId;
    }

    const coordinators = await User.find(userFilter)
      .select("name email phone department designation isActive")
      .sort({ name: 1 })
      .lean();
    const coordinatorIds = coordinators.map((coordinator) => coordinator._id);

    const targets = await getTargets();
    const [tasks, salaries] = await Promise.all([
      MeetingCoordinatorTask.find({
        coordinatorId: { $in: coordinatorIds },
        taskDate: { $gte: `${month}-01`, $lte: `${month}-31` },
      })
        .populate("reviewedBy", "name email role")
        .sort({ taskDate: -1, createdAt: -1 })
        .lean(),
      req.user.role === "admin"
        ? Salary.find({ userId: { $in: coordinatorIds } }).lean()
        : [],
    ]);
    const salaryByUser = new Map(
      salaries.map((salary) => [String(salary.userId), salary]),
    );

    const report = new Map(
      coordinators.map((coordinator) => [
        String(coordinator._id),
        {
          coordinator,
          ...(req.user.role === "admin"
            ? {
                salary: getSalarySummary(
                  salaryByUser.get(String(coordinator._id)),
                ),
              }
            : {}),
          totalTasks: 0,
          pendingTasks: 0,
          approvedTasks: 0,
          rejectedTasks: 0,
          typeTotals: buildTypeTotals(targets),
          days: new Map(),
        },
      ]),
    );

    for (const rawTask of tasks) {
      const task = normalizeTask(rawTask);
      const entry = report.get(String(task.coordinatorId));
      if (!entry) continue;
      entry.totalTasks += 1;
      entry[`${task.status}Tasks`] += 1;
      addToTypeTotals(entry.typeTotals, task);

      const day = entry.days.get(task.taskDate) || {
        date: task.taskDate,
        totalTasks: 0,
        typeTotals: buildTypeTotals(targets),
        tasks: [],
      };
      day.totalTasks += 1;
      addToTypeTotals(day.typeTotals, task);
      day.tasks.push(task);
      entry.days.set(task.taskDate, day);
    }

    return res.status(200).json({
      success: true,
      month,
      targets,
      coordinators: Array.from(report.values()).map((entry) => ({
        ...entry,
        days: Array.from(entry.days.values()),
      })),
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

const getMeetingCoordinatorTargets = async (req, res) => {
  try {
    return res.status(200).json({ success: true, targets: await getTargets() });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

// Body: { targets: { email: 100, one_to_one: 50, meeting_followup: null } }.
// Send only the types you want to change; null or "" clears a target.
const updateMeetingCoordinatorTargets = async (req, res) => {
  try {
    const input = req.body?.targets;
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      return res.status(400).json({
        success: false,
        message: "targets must be an object",
      });
    }

    const update = {};
    for (const [type, raw] of Object.entries(input)) {
      if (!TASK_TYPES.includes(type)) {
        return res.status(400).json({
          success: false,
          message: `Unknown task type: ${type}`,
        });
      }
      if (raw === null || raw === "") {
        update[`targets.${type}`] = null;
        continue;
      }
      const value = Number(raw);
      if (!Number.isInteger(value) || value < 1 || value > 100000) {
        return res.status(400).json({
          success: false,
          message: `${TASK_TYPE_CONFIG[type].label} target must be a whole number of 1 or more, or empty for no target`,
        });
      }
      update[`targets.${type}`] = value;
    }
    if (!Object.keys(update).length) {
      return res.status(400).json({
        success: false,
        message: "Provide at least one target to update",
      });
    }

    await MeetingCoordinatorSettings.findOneAndUpdate(
      { key: "default" },
      { $set: { ...update, updatedBy: req.user.userId } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
    return res.status(200).json({
      success: true,
      message: "Targets updated successfully",
      targets: await getTargets(),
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
  getMeetingCoordinatorActivityReport,
  reviewMeetingCoordinatorTask,
  deleteMeetingCoordinatorTask,
  getMeetingCoordinatorTargets,
  updateMeetingCoordinatorTargets,
};
