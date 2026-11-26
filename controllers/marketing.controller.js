const mongoose = require("mongoose");
const MarketingTarget = require("../models/marketingTarget.model");
const MarketingSubmission = require("../models/marketingSubmission.model");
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
      trainerId: req.user.userId,
      periodType,
      ...period,
      emailTarget: emails,
      whatsappTarget: whatsapp,
    });

    const data = await MarketingTarget.findById(target._id)
      .populate(
        "marketingEmployeeId",
        "name email designation department profilePhoto",
      )
      .populate("trainerId", "name email")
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

const getTrainerMarketingTargets = async (req, res) => {
  try {
    const filter = { trainerId: req.user.userId };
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
    const [
      targets,
      pendingSubmissions,
      assignedMarketingEmployeeIds,
      totalMarketingEmployees,
    ] = await Promise.all([
      MarketingTarget.find({ trainerId })
        .populate(
          "marketingEmployeeId",
          "name email designation department profilePhoto",
        )
        .sort({ periodStart: -1, createdAt: -1 })
        .lean(),
      MarketingSubmission.countDocuments({
        trainerId,
        reviewStatus: "pending",
      }),
      MarketingTarget.distinct("marketingEmployeeId", { trainerId }),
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
      ? { trainerId: req.user.userId }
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

    const attachmentUrl = req.file
      ? await uploadToCloudinary(req.file.buffer, "marketing_submissions")
      : "";
    const submission = await MarketingSubmission.create({
      targetId: target._id,
      marketingEmployeeId: req.user.userId,
      trainerId: target.trainerId,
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
      trainerId: req.user.userId,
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
      })
        .populate("trainerId", "name email")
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

module.exports = {
  createMarketingTarget,
  getTrainerMarketingEmployees,
  getTrainerMarketingTargets,
  getTrainerMarketingDashboard,
  getTrainerMarketingSubmissions,
  reviewMarketingSubmission,
  getMarketingDashboard,
  getMarketingSubmissions: (req, res) => getMarketingSubmissions(req, res),
  submitMarketingWork,
};
