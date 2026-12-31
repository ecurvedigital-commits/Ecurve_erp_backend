const mongoose = require("mongoose");
const MarketingTarget = require("../models/marketingTarget.model");
const MarketingSubmission = require("../models/marketingSubmission.model");
const { hasScreenshot } = require("../utils/roles");
const User = require("../models/user.model");
const { uploadToCloudinary } = require("../config/cloudinary");

const DAY_IN_MS = 24 * 60 * 60 * 1000;

const getIndiaDate = () => {
  const parts = new Intl.DateTimeFormat("en-GB", {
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

const isValidDateOnly = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
};

const getTargetPeriod = (periodType, periodStart) => {
  if (
    !["daily", "weekly", "monthly"].includes(periodType) ||
    !isValidDateOnly(periodStart)
  ) {
    return null;
  }

  const start = new Date(`${periodStart}T00:00:00.000Z`);
  if (periodType === "daily") {
    return { periodStart, periodEnd: periodStart };
  }

  if (periodType === "weekly") {
    if (start.getUTCDay() !== 1) {
      return null;
    }
    return {
      periodStart,
      periodEnd: new Date(start.getTime() + 6 * DAY_IN_MS)
        .toISOString()
        .slice(0, 10),
    };
  }

  if (!periodStart.endsWith("-01")) {
    return null;
  }
  const [year, month] = periodStart.slice(0, 7).split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    periodStart,
    periodEnd: `${periodStart.slice(0, 7)}-${String(lastDay).padStart(2, "0")}`,
  };
};

const readNonNegativeInteger = (value) => {
  if (
    typeof value !== "number" &&
    !(typeof value === "string" && value.trim() !== "")
  ) {
    return null;
  }

  const number = Number(value);
  return Number.isInteger(number) && number >= 0 ? number : null;
};

const getPagination = (query) => {
  const page = query.page === undefined ? 1 : Number(query.page);
  const limit = query.limit === undefined ? 25 : Number(query.limit);
  if (
    !Number.isInteger(page) ||
    page < 1 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100
  ) {
    return null;
  }

  return { page, limit, skip: (page - 1) * limit };
};

const isValidDateRange = (fromDate, toDate) =>
  (fromDate === undefined || isValidDateOnly(fromDate)) &&
  (toDate === undefined || isValidDateOnly(toDate)) &&
  (fromDate === undefined || toDate === undefined || fromDate <= toDate);

const getTrainerAssignmentClauses = async (userId) => {
  const adminIds = await User.distinct("_id", { role: "admin" });
  return [
    { trainerId: userId },
    { assignmentScope: "all_trainers" },
    { trainerId: { $in: adminIds } },
  ];
};

const getTargetMetrics = async (targets) => {
  if (targets.length === 0) {
    return [];
  }

  const targetIds = targets.map((target) => target._id);
  const approvedSubmissions = await MarketingSubmission.find({
    targetId: { $in: targetIds },
    reviewStatus: "approved",
  })
    .select("targetId emailsSent whatsappMessagesSent")
    .lean();

  const totalsByTarget = new Map();
  for (const submission of approvedSubmissions) {
    const targetKey = submission.targetId.toString();
    const totals = totalsByTarget.get(targetKey) || {
      approvedEmails: 0,
      approvedWhatsappMessages: 0,
    };
    totals.approvedEmails += submission.emailsSent;
    totals.approvedWhatsappMessages += submission.whatsappMessagesSent;
    totalsByTarget.set(targetKey, totals);
  }

  return targets.map((target) => {
    const totals = totalsByTarget.get(target._id.toString()) || {
      approvedEmails: 0,
      approvedWhatsappMessages: 0,
    };
    const totalTarget = target.emailTarget + target.whatsappTarget;
    const achievedTarget =
      Math.min(totals.approvedEmails, target.emailTarget) +
      Math.min(totals.approvedWhatsappMessages, target.whatsappTarget);
    const productivityPercent =
      totalTarget === 0
        ? 0
        : Math.round((achievedTarget / totalTarget) * 100);
    return {
      ...target,
      approvedEmails: totals.approvedEmails,
      approvedWhatsappMessages: totals.approvedWhatsappMessages,
      productivityPercent,
    };
  });
};

const createMarketingTarget = async (req, res) => {
  try {
    const {
      marketingEmployeeId,
      periodType,
      periodStart,
      emailTarget,
      whatsappTarget,
    } = req.body || {};
    const period = getTargetPeriod(periodType, periodStart);
    const emails = readNonNegativeInteger(emailTarget);
    const whatsapp = readNonNegativeInteger(whatsappTarget);

    if (!mongoose.isValidObjectId(marketingEmployeeId)) {
      return res.status(400).json({
        success: false,
        message: "A valid marketingEmployeeId is required",
      });
    }
    if (!period) {
      return res.status(400).json({
        success: false,
        message:
          "periodType must be daily, weekly, or monthly; periodStart must be a valid date (weekly starts Monday, monthly starts on day 01)",
      });
    }
    if (emails === null || whatsapp === null || emails + whatsapp < 1) {
      return res.status(400).json({
        success: false,
        message:
          "emailTarget and whatsappTarget must be non-negative integers and their total must be greater than zero",
      });
    }

    const employee = await User.findOne({
      _id: marketingEmployeeId,
      role: "marketing_employee",
      isActive: { $ne: false },
    }).select("_id");
    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Active marketing employee not found",
      });
    }

    const target = await MarketingTarget.create({
      marketingEmployeeId: employee._id,
      trainerId: req.user.role === "admin" ? null : req.user.userId,
      assignedBy: req.user.userId,
      assignmentScope:
        req.user.role === "admin" ? "all_trainers" : "trainer",
      periodType,
      ...period,
      emailTarget: emails,
      whatsappTarget: whatsapp,
      isActive: true,
    });

    const data = await MarketingTarget.findById(target._id)
      .populate(
        "marketingEmployeeId",
        "name email designation department profilePhoto",
      )
      .populate("trainerId", "name email")
      .populate("assignedBy", "name email role")
      .lean();

    return res.status(201).json({
      success: true,
      message: "Marketing target assigned successfully",
      data: { ...data, approvedEmails: 0, approvedWhatsappMessages: 0, productivityPercent: 0 },
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "A target already exists for this employee and period",
      });
    }
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const updateMarketingTarget = async (req, res) => {
  try {
    const { targetId } = req.params;
    if (!mongoose.isValidObjectId(targetId)) {
      return res.status(400).json({
        success: false,
        message: "A valid targetId is required",
      });
    }

    const targetFilter = {
      _id: targetId,
      isActive: { $ne: false },
    };
    if (req.user.role !== "admin") {
      targetFilter.trainerId = req.user.userId;
    }
    const target = await MarketingTarget.findOne(targetFilter);
    if (!target) {
      return res.status(404).json({
        success: false,
        message: "Active target not found or not assigned by you",
      });
    }

    const body = req.body || {};
    const editableFields = [
      "periodType",
      "periodStart",
      "emailTarget",
      "whatsappTarget",
    ];
    if (!editableFields.some((field) => body[field] !== undefined)) {
      return res.status(400).json({
        success: false,
        message:
          "At least one of periodType, periodStart, emailTarget, or whatsappTarget is required",
      });
    }

    const periodType =
      body.periodType === undefined ? target.periodType : body.periodType;
    const periodStart =
      body.periodStart === undefined ? target.periodStart : body.periodStart;
    const period = getTargetPeriod(periodType, periodStart);
    if (!period) {
      return res.status(400).json({
        success: false,
        message:
          "periodType must be daily, weekly, or monthly; periodStart must be a valid date (weekly starts Monday, monthly starts on day 01)",
      });
    }

    const emailTarget = readNonNegativeInteger(
      body.emailTarget === undefined ? target.emailTarget : body.emailTarget,
    );
    const whatsappTarget = readNonNegativeInteger(
      body.whatsappTarget === undefined
        ? target.whatsappTarget
        : body.whatsappTarget,
    );
    if (
      emailTarget === null ||
      whatsappTarget === null ||
      emailTarget + whatsappTarget < 1
    ) {
      return res.status(400).json({
        success: false,
        message:
          "emailTarget and whatsappTarget must be non-negative integers and their total must be greater than zero",
      });
    }

    target.periodType = periodType;
    target.periodStart = period.periodStart;
    target.periodEnd = period.periodEnd;
    target.emailTarget = emailTarget;
    target.whatsappTarget = whatsappTarget;
    await target.save();

    const data = await MarketingTarget.findById(target._id)
      .populate(
        "marketingEmployeeId",
        "name email designation department profilePhoto",
      )
      .populate("trainerId", "name email")
      .lean();
    const [targetWithMetrics] = await getTargetMetrics([data]);

    return res.status(200).json({
      success: true,
      message: "Marketing target updated successfully",
      data: targetWithMetrics,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "A target already exists for this employee and period",
      });
    }
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const deleteMarketingTarget = async (req, res) => {
  try {
    const { targetId } = req.params;
    if (!mongoose.isValidObjectId(targetId)) {
      return res.status(400).json({
        success: false,
        message: "A valid targetId is required",
      });
    }

    const targetFilter = {
      _id: targetId,
      isActive: { $ne: false },
    };
    if (req.user.role !== "admin") {
      targetFilter.trainerId = req.user.userId;
    }
    const target = await MarketingTarget.findOneAndUpdate(
      targetFilter,
      { $set: { isActive: false } },
      { new: true },
    )
      .select("_id isActive")
      .lean();

    if (!target) {
      return res.status(404).json({
        success: false,
        message: "Active target not found or not assigned by you",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Marketing target deactivated; submission history was preserved",
      data: target,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getTrainerMarketingEmployees = async (req, res) => {
  try {
    const marketingEmployees = await User.find({
      role: "marketing_employee",
      isActive: { $ne: false },
    })
      .select("_id name email designation department profilePhoto")
      .sort({ name: 1 })
      .lean();

    return res.status(200).json({
      success: true,
      total: marketingEmployees.length,
      marketingEmployees,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getMarketingEmployeesWithTargets = async (req, res) => {
  try {
    const { marketingEmployeeId, periodType, includeInactive } = req.query;

    if (
      marketingEmployeeId !== undefined &&
      !mongoose.isValidObjectId(marketingEmployeeId)
    ) {
      return res.status(400).json({
        success: false,
        message: "marketingEmployeeId must be a valid ID",
      });
    }
    if (
      periodType !== undefined &&
      !["daily", "weekly", "monthly"].includes(periodType)
    ) {
      return res.status(400).json({
        success: false,
        message: "periodType must be daily, weekly, or monthly",
      });
    }
    if (
      includeInactive !== undefined &&
      !["true", "false"].includes(String(includeInactive).toLowerCase())
    ) {
      return res.status(400).json({
        success: false,
        message: "includeInactive must be true or false",
      });
    }

    const employeeFilter = { role: "marketing_employee", isActive: { $ne: false } };
    if (marketingEmployeeId !== undefined) {
      employeeFilter._id = marketingEmployeeId;
    }

    const employees = await User.find(employeeFilter)
      .select("_id name email role phone designation department profilePhoto isActive")
      .sort({ name: 1 })
      .lean();
    const employeeIds = employees.map((employee) => employee._id);
    const targetFilter = {
      marketingEmployeeId: { $in: employeeIds },
    };
    if (req.user.role !== "admin") {
      targetFilter.$or = await getTrainerAssignmentClauses(req.user.userId);
    }
    if (periodType !== undefined) {
      targetFilter.periodType = periodType;
    }
    if (String(includeInactive).toLowerCase() !== "true") {
      targetFilter.isActive = { $ne: false };
    }

    const targets = await MarketingTarget.find(targetFilter)
      .populate("trainerId", "name email")
      .populate("assignedBy", "name email role")
      .sort({ periodStart: -1, createdAt: -1 })
      .lean();
    const targetsWithMetrics = await getTargetMetrics(targets);
    const targetsByEmployee = new Map();
    for (const target of targetsWithMetrics) {
      const employeeKey = target.marketingEmployeeId.toString();
      const employeeTargets = targetsByEmployee.get(employeeKey) || {
        daily: [],
        weekly: [],
        monthly: [],
      };
      employeeTargets[target.periodType].push(target);
      targetsByEmployee.set(employeeKey, employeeTargets);
    }

    const data = employees.map((employee) => {
      const assignedTargets = targetsByEmployee.get(employee._id.toString()) || {
        daily: [],
        weekly: [],
        monthly: [],
      };
      return {
        ...employee,
        assignedTargets: {
          total:
            assignedTargets.daily.length +
            assignedTargets.weekly.length +
            assignedTargets.monthly.length,
          daily: assignedTargets.daily,
          weekly: assignedTargets.weekly,
          monthly: assignedTargets.monthly,
        },
      };
    });

    return res.status(200).json({
      success: true,
      total: data.length,
      filters: {
        marketingEmployeeId: marketingEmployeeId || null,
        periodType: periodType || null,
        includeInactive: String(includeInactive).toLowerCase() === "true",
      },
      employees: data,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getTrainerMarketingTargets = async (req, res) => {
  try {
    const filter = { isActive: { $ne: false } };
    if (req.user.role !== "admin") {
      filter.$or = await getTrainerAssignmentClauses(req.user.userId);
    }
    if (req.query.marketingEmployeeId !== undefined) {
      if (!mongoose.isValidObjectId(req.query.marketingEmployeeId)) {
        return res.status(400).json({
          success: false,
          message: "marketingEmployeeId must be a valid ID",
        });
      }
      filter.marketingEmployeeId = req.query.marketingEmployeeId;
    }

    const targets = await MarketingTarget.find(filter)
      .populate(
        "marketingEmployeeId",
        "name email designation department profilePhoto",
      )
      .populate("assignedBy", "name email role")
      .sort({ periodStart: -1, createdAt: -1 })
      .lean();
    const data = await getTargetMetrics(targets);

    return res.status(200).json({
      success: true,
      total: data.length,
      targets: data,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getTrainerMarketingDashboard = async (req, res) => {
  try {
    const trainerId = req.user.userId;
    const assignmentClauses =
      req.user.role === "admin"
        ? [{ trainerId }]
        : await getTrainerAssignmentClauses(trainerId);
    const [
      targets,
      pendingSubmissions,
      assignedMarketingEmployeeIds,
      totalMarketingEmployees,
    ] = await Promise.all([
      MarketingTarget.find({
        isActive: { $ne: false },
        $or: assignmentClauses,
      })
        .populate(
          "marketingEmployeeId",
          "name email designation department profilePhoto",
        )
        .populate("assignedBy", "name email role")
        .sort({ periodStart: -1, createdAt: -1 })
        .lean(),
      MarketingSubmission.countDocuments({
        reviewStatus: "pending",
        $or: assignmentClauses,
      }),
      MarketingTarget.distinct("marketingEmployeeId", {
        isActive: { $ne: false },
        $or: assignmentClauses,
      }),
      User.countDocuments({
        role: "marketing_employee",
        isActive: { $ne: false },
      }),
    ]);

    return res.status(200).json({
      success: true,
      stats: {
        totalMarketingEmployees,
        assignedMarketingEmployees: assignedMarketingEmployeeIds.length,
        pendingSubmissions,
      },
      targets: await getTargetMetrics(targets),
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getMarketingSubmissions = async (req, res, trainerView = false) => {
  try {
    const filter = trainerView
      ? {
          $or:
            req.user.role === "admin"
              ? [{ trainerId: req.user.userId }]
              : await getTrainerAssignmentClauses(req.user.userId),
        }
      : { marketingEmployeeId: req.user.userId };
    if (req.query.targetId !== undefined) {
      if (!mongoose.isValidObjectId(req.query.targetId)) {
        return res.status(400).json({
          success: false,
          message: "targetId must be a valid ID",
        });
      }
      filter.targetId = req.query.targetId;
    }
    if (req.query.status !== undefined) {
      const status = String(req.query.status).toLowerCase();
      if (!["pending", "approved", "rejected"].includes(status)) {
        return res.status(400).json({
          success: false,
          message: "status must be pending, approved, or rejected",
        });
      }
      filter.reviewStatus = status;
    }
    if (req.query.date !== undefined) {
      if (!isValidDateOnly(req.query.date)) {
        return res.status(400).json({
          success: false,
          message: "date must be a valid YYYY-MM-DD date",
        });
      }
      filter.workDate = req.query.date;
    }

    const submissions = await MarketingSubmission.find(filter)
      .populate("targetId")
      .populate(
        "marketingEmployeeId",
        "name email designation department profilePhoto",
      )
      .populate("reviewedBy", "name email")
      .sort({ workDate: -1, createdAt: -1 })
      .lean();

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

const getTrainerMarketingSubmissions = (req, res) =>
  getMarketingSubmissions(req, res, true);

const submitMarketingWork = async (req, res) => {
  try {
    const { targetId, workDate, description } = req.body || {};
    const channel =
      typeof req.body?.channel === "string"
        ? req.body.channel.toLowerCase()
        : "";
    const activityCount = readNonNegativeInteger(req.body?.activityCount);

    if (!mongoose.isValidObjectId(targetId)) {
      return res.status(400).json({
        success: false,
        message: "A valid targetId is required",
      });
    }
    if (!isValidDateOnly(workDate)) {
      return res.status(400).json({
        success: false,
        message: "workDate must be a valid YYYY-MM-DD date",
      });
    }
    if (!["email", "whatsapp"].includes(channel)) {
      return res.status(400).json({
        success: false,
        message: "channel must be email or whatsapp",
      });
    }
    if (activityCount === null || activityCount < 1) {
      return res.status(400).json({
        success: false,
        message: "activityCount must be a positive integer",
      });
    }
    if (typeof description !== "string" || !description.trim()) {
      return res.status(400).json({
        success: false,
        message: "A work description is required",
      });
    }

    const target = await MarketingTarget.findOne({
      _id: targetId,
      marketingEmployeeId: req.user.userId,
      isActive: { $ne: false },
    });
    if (!target) {
      return res.status(404).json({
        success: false,
        message: "Marketing target not found",
      });
    }
    if (workDate < target.periodStart || workDate > target.periodEnd) {
      return res.status(400).json({
        success: false,
        message: "workDate must be within the target period",
      });
    }

    const existingSubmission = await MarketingSubmission.findOne({
      targetId: target._id,
      workDate,
      channel,
    }).select("_id");
    if (existingSubmission) {
      return res.status(409).json({
        success: false,
        message:
          "Work for this channel has already been submitted for this target and date",
      });
    }

    if (!hasScreenshot(req.file ? [req.file] : [])) {
      return res.status(400).json({
        success: false,
        message: "Attach a screenshot to submit this work",
      });
    }
    const attachmentUrl = await uploadToCloudinary(
      req.file.buffer,
      "marketing_submissions",
    );
    const submission = await MarketingSubmission.create({
      targetId: target._id,
      marketingEmployeeId: req.user.userId,
      trainerId: target.trainerId,
      assignmentScope: target.assignmentScope || "trainer",
      workDate,
      channel,
      activityCount,
      emailsSent: channel === "email" ? activityCount : 0,
      whatsappMessagesSent: channel === "whatsapp" ? activityCount : 0,
      description: description.trim(),
      attachmentUrl,
    });

    return res.status(201).json({
      success: true,
      message: "Daily marketing work submitted for trainer review",
      data: submission,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "Work for this channel has already been submitted for this target and date",
      });
    }
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const reviewMarketingSubmission = async (req, res) => {
  try {
    const { submissionId } = req.params;
    const { status, comment } = req.body || {};
    const normalizedStatus =
      typeof status === "string" ? status.toLowerCase() : "";

    if (!mongoose.isValidObjectId(submissionId)) {
      return res.status(400).json({
        success: false,
        message: "A valid submissionId is required",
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

    const submission = await MarketingSubmission.findOne({
      _id: submissionId,
      $or:
        req.user.role === "admin"
          ? [{ trainerId: req.user.userId }]
          : await getTrainerAssignmentClauses(req.user.userId),
    });
    if (!submission) {
      return res.status(404).json({
        success: false,
        message: "Submission not found on your assigned marketing targets",
      });
    }

    submission.reviewStatus = normalizedStatus;
    submission.reviewedAt = new Date();
    submission.reviewedBy = req.user.userId;
    submission.reviewComment = comment ? comment.trim() : "";
    await submission.save();

    const data = await MarketingSubmission.findById(submission._id)
      .populate("targetId")
      .populate(
        "marketingEmployeeId",
        "name email designation department profilePhoto",
      )
      .populate("reviewedBy", "name email")
      .lean();

    return res.status(200).json({
      success: true,
      message: `Marketing work ${normalizedStatus} successfully`,
      data,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const deleteMarketingSubmission = async (req, res) => {
  try {
    const { submissionId } = req.params;
    if (!mongoose.isValidObjectId(submissionId)) {
      return res.status(400).json({
        success: false,
        message: "A valid submissionId is required",
      });
    }

    const submission = await MarketingSubmission.findOneAndDelete({
      _id: submissionId,
      $or: await getTrainerAssignmentClauses(req.user.userId),
    })
      .select("_id targetId marketingEmployeeId workDate channel activityCount reviewStatus")
      .lean();

    if (!submission) {
      return res.status(404).json({
        success: false,
        message: "Submission not found on your assigned marketing targets",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Marketing task deleted successfully",
      data: submission,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getMarketingDashboard = async (req, res) => {
  try {
    const date = req.query.date === undefined ? getIndiaDate() : req.query.date;
    if (!isValidDateOnly(date)) {
      return res.status(400).json({
        success: false,
        message: "date must be a valid YYYY-MM-DD date",
      });
    }

    const [employee, assignedTargets, recentSubmissions] = await Promise.all([
      User.findById(req.user.userId)
        .select("name email role phone designation department profilePhoto")
        .lean(),
      MarketingTarget.find({
        marketingEmployeeId: req.user.userId,
        isActive: { $ne: false },
      })
        .populate("trainerId", "name email")
        .populate("assignedBy", "name email role")
        .sort({ periodStart: -1 })
        .lean(),
      MarketingSubmission.find({ marketingEmployeeId: req.user.userId })
        .populate("targetId")
        .populate("reviewedBy", "name email")
        .sort({ workDate: -1, createdAt: -1 })
        .limit(10)
        .lean(),
    ]);

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Marketing employee not found",
      });
    }

    const targetMetrics = await getTargetMetrics(assignedTargets);
    const targetOptions = targetMetrics.map((target) => ({
      ...target,
      isActiveForDate: target.periodStart <= date && target.periodEnd >= date,
    }));
    return res.status(200).json({
      success: true,
      date,
      profile: employee,
      targets: targetOptions,
      activeTargets: targetOptions.filter((target) => target.isActiveForDate),
      dailyTargets: targetOptions,
      recentSubmissions,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getMarketingProfile = async (req, res) => {
  try {
    const profile = await User.findOne({
      _id: req.user.userId,
      role: "marketing_employee",
      isActive: { $ne: false },
    })
      .select("name email role phone designation department profilePhoto")
      .lean();

    if (!profile) {
      return res.status(404).json({
        success: false,
        message: "Active marketing employee profile not found",
      });
    }

    return res.status(200).json({
      success: true,
      data: profile,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const updateMarketingProfile = async (req, res) => {
  try {
    const profile = await User.findOne({
      _id: req.user.userId,
      role: "marketing_employee",
      isActive: { $ne: false },
    });
    if (!profile) {
      return res.status(404).json({
        success: false,
        message: "Active marketing employee profile not found",
      });
    }

    const body = req.body || {};
    const fields = ["name", "phone", "designation", "department"];
    const hasEditableBodyField = fields.some(
      (field) => body[field] !== undefined,
    );
    if (!hasEditableBodyField && body.profilePhoto === undefined && !req.file) {
      return res.status(400).json({
        success: false,
        message:
          "Provide at least one editable field: name, phone, designation, department, or profilePhoto",
      });
    }

    for (const field of fields) {
      if (body[field] !== undefined) {
        if (typeof body[field] !== "string") {
          return res.status(400).json({
            success: false,
            message: `${field} must be a string`,
          });
        }
        const value = body[field].trim();
        if (field === "name" && !value) {
          return res.status(400).json({
            success: false,
            message: "name cannot be empty",
          });
        }
        profile[field] = value;
      }
    }

    if (req.file) {
      profile.profilePhoto = await uploadToCloudinary(
        req.file.buffer,
        "user_profiles",
      );
    } else if (body.profilePhoto !== undefined) {
      if (typeof body.profilePhoto !== "string") {
        return res.status(400).json({
          success: false,
          message: "profilePhoto must be a URL string",
        });
      }
      const photoUrl = body.profilePhoto.trim();
      if (photoUrl) {
        try {
          const parsedUrl = new URL(photoUrl);
          if (!["http:", "https:"].includes(parsedUrl.protocol)) {
            throw new Error("Unsupported protocol");
          }
          profile.profilePhoto = parsedUrl.toString();
        } catch {
          return res.status(400).json({
            success: false,
            message: "profilePhoto must be a valid HTTP or HTTPS URL",
          });
        }
      } else {
        profile.profilePhoto = "";
      }
    }

    await profile.save();
    return res.status(200).json({
      success: true,
      message: "Marketing employee profile updated successfully",
      data: {
        id: profile._id,
        name: profile.name,
        email: profile.email,
        role: profile.role,
        phone: profile.phone,
        designation: profile.designation,
        department: profile.department,
        profilePhoto: profile.profilePhoto,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const deleteMarketingProfile = async (req, res) => {
  try {
    const profile = await User.findOneAndUpdate(
      {
        _id: req.user.userId,
        role: "marketing_employee",
        isActive: { $ne: false },
      },
      { $set: { isActive: false } },
      { new: true },
    )
      .select("_id name email role isActive")
      .lean();

    if (!profile) {
      return res.status(404).json({
        success: false,
        message: "Active marketing employee profile not found",
      });
    }

    return res.status(200).json({
      success: true,
      message:
        "Marketing employee account deactivated; targets and submission history were preserved",
      data: profile,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getAdminMarketingOverview = async (req, res) => {
  try {
    const {
      marketingEmployeeId,
      department,
      periodType,
      fromDate,
      toDate,
      isActive,
    } = req.query;

    if (!isValidDateRange(fromDate, toDate)) {
      return res.status(400).json({
        success: false,
        message:
          "fromDate and toDate must be valid YYYY-MM-DD dates, and fromDate cannot be after toDate",
      });
    }
    if (
      periodType !== undefined &&
      !["daily", "weekly", "monthly"].includes(periodType)
    ) {
      return res.status(400).json({
        success: false,
        message: "periodType must be daily, weekly, or monthly",
      });
    }
    if (
      marketingEmployeeId !== undefined &&
      !mongoose.isValidObjectId(marketingEmployeeId)
    ) {
      return res.status(400).json({
        success: false,
        message: "marketingEmployeeId must be a valid ID",
      });
    }
    if (
      isActive !== undefined &&
      !["true", "false"].includes(String(isActive).toLowerCase())
    ) {
      return res.status(400).json({
        success: false,
        message: "isActive must be true or false",
      });
    }

    const employeeFilter = { role: "marketing_employee" };
    if (marketingEmployeeId !== undefined) {
      employeeFilter._id = marketingEmployeeId;
    }
    if (department !== undefined) {
      if (typeof department !== "string" || !department.trim()) {
        return res.status(400).json({
          success: false,
          message: "department must be a non-empty string",
        });
      }
      employeeFilter.department = department.trim();
    }
    if (isActive !== undefined) {
      employeeFilter.isActive =
        String(isActive).toLowerCase() === "true"
          ? { $ne: false }
          : false;
    }

    const employees = await User.find(employeeFilter)
      .select("_id name email role phone designation department profilePhoto isActive")
      .sort({ name: 1 })
      .lean();
    const employeeIds = employees.map((employee) => employee._id);

    const targetMatch = { marketingEmployeeId: { $in: employeeIds } };
    if (periodType !== undefined) {
      targetMatch.periodType = periodType;
    }
    if (fromDate !== undefined) {
      targetMatch.periodEnd = { $gte: fromDate };
    }
    if (toDate !== undefined) {
      targetMatch.periodStart = {
        ...(targetMatch.periodStart || {}),
        $lte: toDate,
      };
    }

    const submissionMatch = { marketingEmployeeId: { $in: employeeIds } };
    if (fromDate !== undefined || toDate !== undefined) {
      submissionMatch.workDate = {};
      if (fromDate !== undefined) {
        submissionMatch.workDate.$gte = fromDate;
      }
      if (toDate !== undefined) {
        submissionMatch.workDate.$lte = toDate;
      }
    }

    const submissionPipeline = [{ $match: submissionMatch }];
    if (periodType !== undefined) {
      submissionPipeline.push(
        {
          $lookup: {
            from: MarketingTarget.collection.name,
            localField: "targetId",
            foreignField: "_id",
            as: "target",
          },
        },
        { $unwind: "$target" },
        { $match: { "target.periodType": periodType } },
      );
    }
    submissionPipeline.push({
      $group: {
        _id: "$marketingEmployeeId",
        total: { $sum: 1 },
        pending: {
          $sum: {
            $cond: [{ $eq: ["$reviewStatus", "pending"] }, 1, 0],
          },
        },
        approved: {
          $sum: {
            $cond: [{ $eq: ["$reviewStatus", "approved"] }, 1, 0],
          },
        },
        rejected: {
          $sum: {
            $cond: [{ $eq: ["$reviewStatus", "rejected"] }, 1, 0],
          },
        },
      },
    });

    const [targetGroups, submissionGroups] =
      employeeIds.length === 0
        ? [[], []]
        : await Promise.all([
            MarketingTarget.aggregate([
              { $match: targetMatch },
              {
                $group: {
                  _id: "$marketingEmployeeId",
                  total: { $sum: 1 },
                  active: {
                    $sum: {
                      $cond: [{ $eq: ["$isActive", false] }, 0, 1],
                    },
                  },
                  daily: {
                    $sum: {
                      $cond: [{ $eq: ["$periodType", "daily"] }, 1, 0],
                    },
                  },
                  weekly: {
                    $sum: {
                      $cond: [{ $eq: ["$periodType", "weekly"] }, 1, 0],
                    },
                  },
                  monthly: {
                    $sum: {
                      $cond: [{ $eq: ["$periodType", "monthly"] }, 1, 0],
                    },
                  },
                },
              },
            ]),
            MarketingSubmission.aggregate(submissionPipeline),
          ]);

    const targetsByEmployee = new Map(
      targetGroups.map((group) => [group._id.toString(), group]),
    );
    const submissionsByEmployee = new Map(
      submissionGroups.map((group) => [group._id.toString(), group]),
    );
    const data = employees.map((employee) => {
      const employeeKey = employee._id.toString();
      const targets = targetsByEmployee.get(employeeKey);
      const submissions = submissionsByEmployee.get(employeeKey);

      return {
        ...employee,
        assignedTargets: {
          total: targets ? targets.total : 0,
          active: targets ? targets.active : 0,
          daily: targets ? targets.daily : 0,
          weekly: targets ? targets.weekly : 0,
          monthly: targets ? targets.monthly : 0,
        },
        uploadedTasks: {
          total: submissions ? submissions.total : 0,
          pending: submissions ? submissions.pending : 0,
          approved: submissions ? submissions.approved : 0,
          rejected: submissions ? submissions.rejected : 0,
        },
      };
    });

    return res.status(200).json({
      success: true,
      filters: {
        marketingEmployeeId: marketingEmployeeId || null,
        department: department || null,
        periodType: periodType || null,
        fromDate: fromDate || null,
        toDate: toDate || null,
        isActive:
          isActive === undefined ? null : String(isActive).toLowerCase() === "true",
      },
      total: data.length,
      employees: data,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getAdminMarketingTargets = async (req, res) => {
  try {
    const {
      marketingEmployeeId,
      periodType,
      fromDate,
      toDate,
      includeInactive,
    } = req.query;
    const pagination = getPagination(req.query);

    if (!pagination) {
      return res.status(400).json({
        success: false,
        message: "page must be >= 1 and limit must be between 1 and 100",
      });
    }
    if (!isValidDateRange(fromDate, toDate)) {
      return res.status(400).json({
        success: false,
        message:
          "fromDate and toDate must be valid YYYY-MM-DD dates, and fromDate cannot be after toDate",
      });
    }
    if (
      marketingEmployeeId !== undefined &&
      !mongoose.isValidObjectId(marketingEmployeeId)
    ) {
      return res.status(400).json({
        success: false,
        message: "marketingEmployeeId must be a valid ID",
      });
    }
    if (
      periodType !== undefined &&
      !["daily", "weekly", "monthly"].includes(periodType)
    ) {
      return res.status(400).json({
        success: false,
        message: "periodType must be daily, weekly, or monthly",
      });
    }
    if (
      includeInactive !== undefined &&
      !["true", "false"].includes(String(includeInactive).toLowerCase())
    ) {
      return res.status(400).json({
        success: false,
        message: "includeInactive must be true or false",
      });
    }

    const filter = {};
    if (marketingEmployeeId !== undefined) {
      filter.marketingEmployeeId = marketingEmployeeId;
    }
    if (periodType !== undefined) {
      filter.periodType = periodType;
    }
    if (fromDate !== undefined) {
      filter.periodEnd = { $gte: fromDate };
    }
    if (toDate !== undefined) {
      filter.periodStart = { $lte: toDate };
    }
    if (String(includeInactive).toLowerCase() !== "true") {
      filter.isActive = { $ne: false };
    }

    const [total, targets] = await Promise.all([
      MarketingTarget.countDocuments(filter),
      MarketingTarget.find(filter)
        .populate(
          "marketingEmployeeId",
          "name email designation department isActive",
        )
        .populate("trainerId", "name email")
        .populate("assignedBy", "name email role")
        .sort({ periodStart: -1, createdAt: -1 })
        .skip(pagination.skip)
        .limit(pagination.limit)
        .lean(),
    ]);
    const data = await getTargetMetrics(targets);

    return res.status(200).json({
      success: true,
      page: pagination.page,
      limit: pagination.limit,
      total,
      totalPages: Math.ceil(total / pagination.limit),
      targets: data,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getAdminMarketingSubmissions = async (req, res) => {
  try {
    const {
      marketingEmployeeId,
      periodType,
      status,
      date,
      fromDate,
      toDate,
    } = req.query;
    const pagination = getPagination(req.query);

    if (!pagination) {
      return res.status(400).json({
        success: false,
        message: "page must be >= 1 and limit must be between 1 and 100",
      });
    }
    if (!isValidDateRange(fromDate, toDate)) {
      return res.status(400).json({
        success: false,
        message:
          "fromDate and toDate must be valid YYYY-MM-DD dates, and fromDate cannot be after toDate",
      });
    }
    if (date !== undefined && !isValidDateOnly(date)) {
      return res.status(400).json({
        success: false,
        message: "date must be a valid YYYY-MM-DD date",
      });
    }
    if (date !== undefined && (fromDate !== undefined || toDate !== undefined)) {
      return res.status(400).json({
        success: false,
        message: "Use date or fromDate/toDate filters, not both",
      });
    }
    if (
      marketingEmployeeId !== undefined &&
      !mongoose.isValidObjectId(marketingEmployeeId)
    ) {
      return res.status(400).json({
        success: false,
        message: "marketingEmployeeId must be a valid ID",
      });
    }
    if (
      periodType !== undefined &&
      !["daily", "weekly", "monthly"].includes(periodType)
    ) {
      return res.status(400).json({
        success: false,
        message: "periodType must be daily, weekly, or monthly",
      });
    }
    if (
      status !== undefined &&
      !["pending", "approved", "rejected"].includes(status)
    ) {
      return res.status(400).json({
        success: false,
        message: "status must be pending, approved, or rejected",
      });
    }

    const filter = {};
    if (marketingEmployeeId !== undefined) {
      filter.marketingEmployeeId = marketingEmployeeId;
    }
    if (periodType !== undefined) {
      const targetFilter = { periodType };
      if (marketingEmployeeId !== undefined) {
        targetFilter.marketingEmployeeId = marketingEmployeeId;
      }
      filter.targetId = {
        $in: await MarketingTarget.distinct("_id", targetFilter),
      };
    }
    if (status !== undefined) {
      filter.reviewStatus = status;
    }
    if (date !== undefined) {
      filter.workDate = date;
    } else if (fromDate !== undefined || toDate !== undefined) {
      filter.workDate = {};
      if (fromDate !== undefined) {
        filter.workDate.$gte = fromDate;
      }
      if (toDate !== undefined) {
        filter.workDate.$lte = toDate;
      }
    }

    const [total, submissions] = await Promise.all([
      MarketingSubmission.countDocuments(filter),
      MarketingSubmission.find(filter)
        .populate("targetId")
        .populate(
          "marketingEmployeeId",
          "name email designation department isActive",
        )
        .populate("trainerId", "name email")
        .populate("reviewedBy", "name email")
        .sort({ workDate: -1, createdAt: -1 })
        .skip(pagination.skip)
        .limit(pagination.limit)
        .lean(),
    ]);

    return res.status(200).json({
      success: true,
      page: pagination.page,
      limit: pagination.limit,
      total,
      totalPages: Math.ceil(total / pagination.limit),
      submissions,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

module.exports = {
  createMarketingTarget,
  updateMarketingTarget,
  deleteMarketingTarget,
  getTrainerMarketingEmployees,
  getMarketingEmployeesWithTargets,
  getTrainerMarketingTargets,
  getTrainerMarketingDashboard,
  getTrainerMarketingSubmissions,
  reviewMarketingSubmission,
  deleteMarketingSubmission,
  getMarketingDashboard,
  getMarketingProfile,
  updateMarketingProfile,
  deleteMarketingProfile,
  getMarketingSubmissions: (req, res) => getMarketingSubmissions(req, res),
  submitMarketingWork,
  getAdminMarketingOverview,
  getAdminMarketingTargets,
  getAdminMarketingSubmissions,
};
