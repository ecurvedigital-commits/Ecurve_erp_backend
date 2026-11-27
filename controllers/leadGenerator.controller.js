const mongoose = require("mongoose");
const LeadGeneratorRate = require("../models/leadGeneratorRate.model");
const LeadGeneratorTask = require("../models/leadGeneratorTask.model");
const Salary = require("../models/salary");
const User = require("../models/user.model");
const { uploadToCloudinary } = require("../config/cloudinary");

const getIndiaDate = (date = new Date()) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

const getIndiaMonth = () => getIndiaDate().slice(0, 7);

const isValidMonth = (month) =>
  typeof month === "string" &&
  /^\d{4}-(0[1-9]|1[0-2])$/.test(month) &&
  Number(month.slice(0, 4)) >= 1900;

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

const getMonthRange = (month) => {
  const [year, monthNumber] = month.split("-").map(Number);
  const nextMonth =
    monthNumber === 12
      ? `${year + 1}-01-01`
      : `${year}-${String(monthNumber + 1).padStart(2, "0")}-01`;
  return { start: `${month}-01`, endExclusive: nextMonth };
};

const addDay = (date) => {
  const next = new Date(`${date}T00:00:00.000Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
};

const getScore = (startDate, throughDate, approvedDates, today) => {
  let score = 0;
  let productiveDays = 0;
  let missedDays = 0;

  for (let date = startDate; date <= throughDate; date = addDay(date)) {
    const productive = approvedDates.has(date);
    if (date === today && !productive) {
      continue;
    }
    if (productive) {
      score += 1;
      productiveDays += 1;
    } else {
      score -= 1;
      missedDays += 1;
    }
  }

  return { score, productiveDays, missedDays };
};

const getLeadGeneratorDashboard = async (req, res) => {
  try {
    const month =
      req.query.month === undefined ? getIndiaMonth() : req.query.month;
    if (!isValidMonth(month)) {
      return res.status(400).json({
        success: false,
        message: "month must be in YYYY-MM format",
      });
    }

    const profile = await User.findOne({
      _id: req.user.userId,
      role: "lead_generator",
    })
      .select("name email role phone designation department profilePhoto createdAt")
      .lean();

    if (!profile) {
      return res.status(404).json({
        success: false,
        message: "Lead Generator profile not found",
      });
    }

    const today = getIndiaDate();
    const currentMonth = getIndiaMonth();
    const createdDate = getIndiaDate(profile.createdAt);
    const { start, endExclusive } = getMonthRange(month);
    const monthThrough =
      month === currentMonth
        ? today
        : month < currentMonth
          ? new Date(
              Date.UTC(
                Number(month.slice(0, 4)),
                Number(month.slice(5, 7)),
                0,
              ),
            )
              .toISOString()
              .slice(0, 10)
          : null;
    const rangeStart = start > createdDate ? start : createdDate;
    const [salaryRecord, rate, monthTasks, approvedDates] = await Promise.all([
      Salary.findOne({ userId: req.user.userId }).lean(),
      LeadGeneratorRate.findOne({
        leadGeneratorId: req.user.userId,
        adminId: { $exists: true },
      })
        .populate("adminId", "name email")
        .lean(),
      LeadGeneratorTask.find({
        leadGeneratorId: req.user.userId,
        taskDate: { $gte: start, $lt: endExclusive },
      })
        .populate("reviewedBy", "name email role")
        .sort({ taskDate: 1, createdAt: 1 })
        .lean(),
      LeadGeneratorTask.distinct("taskDate", {
        leadGeneratorId: req.user.userId,
        status: "approved",
        taskDate: { $gte: createdDate, $lte: today },
      }),
    ]);

    const approvedDateSet = new Set(approvedDates);
    const lifetimeScore = getScore(
      createdDate,
      today,
      approvedDateSet,
      today,
    );
    const monthApprovedDates = new Set(
      approvedDates.filter(
        (date) => date >= rangeStart && date <= (monthThrough || ""),
      ),
    );
    const monthlyScore =
      monthThrough && rangeStart <= monthThrough
        ? getScore(rangeStart, monthThrough, monthApprovedDates, today)
        : { score: 0, productiveDays: 0, missedDays: 0 };

    const monthly = {
      totalLeads: monthTasks.length,
      approvedLeads: monthTasks.filter((task) => task.status === "approved")
        .length,
      pendingLeads: monthTasks.filter((task) => task.status === "pending")
        .length,
      rejectedLeads: monthTasks.filter((task) => task.status === "rejected")
        .length,
      approvedDays: monthApprovedDates.size,
    };
    const dailyRateByDate = new Map();
    for (const task of monthTasks) {
      if (!dailyRateByDate.has(task.taskDate)) {
        dailyRateByDate.set(task.taskDate, Number(task.rateAtSubmission || 0));
      }
    }
    const monthlyIncentive = Number(
      [...monthApprovedDates]
        .reduce(
          (total, date) => total + (dailyRateByDate.get(date) || 0),
          0,
        )
        .toFixed(2),
    );
    const monthlyBaseSalary = salaryRecord ? Number(salaryRecord.amount) : 0;
    const estimatedMonthlyTotal = Number(
      (monthlyBaseSalary + monthlyIncentive).toFixed(2),
    );

    return res.status(200).json({
      success: true,
      month,
      profile,
      rateSetBy: rate ? rate.adminId : null,
      perLeadRate: rate ? rate.perLeadRate : null,
      earnings: {
        dailyAmount: rate ? rate.perLeadRate : null,
        perLeadAmount: rate ? rate.perLeadRate : null,
        approvedDays: monthly.approvedDays,
        approvedLeads: monthly.approvedLeads,
        pendingLeads: monthly.pendingLeads,
        rejectedLeads: monthly.rejectedLeads,
        approvedDayEarnings: monthlyIncentive,
        approvedLeadEarnings: monthlyIncentive,
      },
      salary: {
        hasAdminSetSalary: Boolean(salaryRecord),
        adminUpdatedSalary: salaryRecord ? monthlyBaseSalary : null,
        monthlyBaseSalary,
        monthlyIncentive,
        estimatedMonthlyTotal,
        updatedAt: salaryRecord ? salaryRecord.updatedAt : null,
      },
      productivity: {
        dailyTarget: 1,
        scoreRule:
          "One point for each calendar day with at least one approved lead; minus one for each completed day without one.",
        cumulativeScore: lifetimeScore.score,
        productiveDays: lifetimeScore.productiveDays,
        missedDays: lifetimeScore.missedDays,
        monthScore: monthlyScore.score,
        monthProductiveDays: monthlyScore.productiveDays,
        monthMissedDays: monthlyScore.missedDays,
      },
      monthly,
      recentLeads: [...monthTasks]
        .sort(
          (first, second) =>
            second.taskDate.localeCompare(first.taskDate) ||
            new Date(second.createdAt).getTime() -
              new Date(first.createdAt).getTime(),
        )
        .slice(0, 10),
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getLeadGeneratorTasks = async (req, res) => {
  try {
    const filter = { leadGeneratorId: req.user.userId };
    if (req.query.month !== undefined) {
      if (!isValidMonth(req.query.month)) {
        return res.status(400).json({
          success: false,
          message: "month must be in YYYY-MM format",
        });
      }
      const { start, endExclusive } = getMonthRange(req.query.month);
      filter.taskDate = { $gte: start, $lt: endExclusive };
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

    const tasks = await LeadGeneratorTask.find(filter)
      .populate("reviewedBy", "name email role")
      .sort({ taskDate: -1, createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      total: tasks.length,
      tasks: tasks.map((task) => ({
        ...task,
        meetingStatus:
          task.status === "approved"
            ? task.meetingStatus || "pending"
            : task.meetingStatus || null,
        meetingStatusScreenshotUrl: task.meetingStatusScreenshotUrl || null,
        meetingStatusUpdatedAt: task.meetingStatusUpdatedAt || null,
        meetingStatusUpdatedBy: task.meetingStatusUpdatedBy || null,
      })),
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getLeadGeneratorSalary = async (req, res) => {
  try {
    const salaryRecord = await Salary.findOne({
      userId: req.user.userId,
    }).lean();
    const amount = salaryRecord ? Number(salaryRecord.amount) : null;

    return res.status(200).json({
      success: true,
      salary: {
        hasSalary: Boolean(salaryRecord),
        amount,
        formattedAmount:
          amount === null ? null : `₹${amount.toLocaleString("en-IN")}`,
        updatedAt: salaryRecord ? salaryRecord.updatedAt : null,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const submitLeadGeneratorTask = async (req, res) => {
  try {
    const { taskDate, title, description } = req.body || {};
    if (!isValidDateOnly(taskDate) || taskDate > getIndiaDate()) {
      return res.status(400).json({
        success: false,
        message: "taskDate must be a valid YYYY-MM-DD date and cannot be in the future",
      });
    }
    if (typeof title !== "string" || !title.trim()) {
      return res.status(400).json({
        success: false,
        message: "A lead title is required",
      });
    }
    if (typeof description !== "string" || !description.trim()) {
      return res.status(400).json({
        success: false,
        message: "A lead description is required",
      });
    }
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "A screenshot file is required",
      });
    }

    const rate = await LeadGeneratorRate.findOne({
      leadGeneratorId: req.user.userId,
      adminId: { $exists: true },
    }).lean();
    if (!rate) {
      return res.status(409).json({
        success: false,
        message:
          "Admin must set your fixed daily amount before you can submit leads",
      });
    }

    const firstLeadForDate = await LeadGeneratorTask.findOne({
      leadGeneratorId: req.user.userId,
      taskDate,
    })
      .sort({ createdAt: 1 })
      .select("rateAtSubmission")
      .lean();
    const screenshotUrl = await uploadToCloudinary(
      req.file.buffer,
      "lead_generator_submissions",
    );
    const task = await LeadGeneratorTask.create({
      leadGeneratorId: req.user.userId,
      taskDate,
      title: title.trim(),
      description: description.trim(),
      screenshotUrl,
      rateAtSubmission: firstLeadForDate
        ? firstLeadForDate.rateAtSubmission
        : rate.perLeadRate,
    });

    return res.status(201).json({
      success: true,
      message: "Lead submitted for trainer approval",
      data: task,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getAdminLeadGenerators = async (req, res) => {
  try {
    const users = await User.find({
      role: "lead_generator",
      isActive: { $ne: false },
    })
      .select(
        "name email role phone designation department profilePhoto isActive",
      )
      .sort({ name: 1 })
      .lean();
    const rates = await LeadGeneratorRate.find({
      leadGeneratorId: { $in: users.map((user) => user._id) },
      adminId: { $exists: true },
    })
      .populate("adminId", "name email")
      .lean();
    const rateByUserId = new Map(
      rates.map((rate) => [String(rate.leadGeneratorId), rate]),
    );

    return res.status(200).json({
      success: true,
      total: users.length,
      leadGenerators: users.map((user) => {
        const rate = rateByUserId.get(String(user._id));
        return {
          ...user,
          rateSetBy: rate ? rate.adminId : null,
          dailyAmount: rate ? rate.perLeadRate : null,
          perLeadRate: rate ? rate.perLeadRate : null,
        };
      }),
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getAdminApprovedLeadGeneratorLeads = async (req, res) => {
  try {
    const filter = { status: "approved" };
    if (req.query.date !== undefined && req.query.month !== undefined) {
      return res.status(400).json({
        success: false,
        message: "Use either date or month, not both",
      });
    }
    if (req.query.date !== undefined) {
      if (!isValidDateOnly(req.query.date)) {
        return res.status(400).json({
          success: false,
          message: "date must be a valid YYYY-MM-DD date",
        });
      }
      filter.taskDate = req.query.date;
    } else if (req.query.month !== undefined) {
      if (!isValidMonth(req.query.month)) {
        return res.status(400).json({
          success: false,
          message: "month must be in YYYY-MM format",
        });
      }
      const { start, endExclusive } = getMonthRange(req.query.month);
      filter.taskDate = { $gte: start, $lt: endExclusive };
    }

    if (req.query.meetingStatus !== undefined) {
      const meetingStatus = String(req.query.meetingStatus).toLowerCase();
      if (
        !["pending", "in_discussion", "rejected", "successful"].includes(
          meetingStatus,
        )
      ) {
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
      .populate(
        "leadGeneratorId",
        "name email phone designation department profilePhoto",
      )
      .populate("reviewedBy", "name email role")
      .populate("meetingStatusUpdatedBy", "name email role")
      .sort({ taskDate: -1, createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      total: leads.length,
      date: req.query.date || null,
      month: req.query.month || null,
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

const setAdminLeadGeneratorRate = async (req, res) => {
  try {
    const { leadGeneratorId } = req.params;
    const rawRate = req.body && req.body.perLeadRate;
    const perLeadRate = Number(rawRate);

    if (!mongoose.isValidObjectId(leadGeneratorId)) {
      return res.status(400).json({
        success: false,
        message: "A valid leadGeneratorId is required",
      });
    }
    if (
      rawRate === undefined ||
      rawRate === null ||
      String(rawRate).trim() === "" ||
      !Number.isFinite(perLeadRate) ||
      perLeadRate <= 0 ||
      Number(perLeadRate.toFixed(2)) !== perLeadRate
    ) {
      return res.status(400).json({
        success: false,
        message: "perLeadRate must be a positive amount with up to 2 decimal places",
      });
    }

    const user = await User.findOne({
      _id: leadGeneratorId,
      role: "lead_generator",
      isActive: { $ne: false },
    })
      .select("name email")
      .lean();
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "Lead Generator not found",
      });
    }

    const rate = await LeadGeneratorRate.findOneAndUpdate(
      { leadGeneratorId },
      {
        $set: {
          adminId: req.user.userId,
          perLeadRate,
        },
      },
      { new: true, upsert: true, runValidators: true },
    )
      .populate("adminId", "name email")
      .lean();

    return res.status(200).json({
      success: true,
      message: "Lead Generator per-lead rate updated successfully",
      data: {
        leadGenerator: user,
        admin: rate.adminId,
        dailyAmount: rate.perLeadRate,
        perLeadRate: rate.perLeadRate,
        updatedAt: rate.updatedAt,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getTrainerLeadGeneratorTasks = async (req, res) => {
  try {
    const filter = {};
    if (req.query.leadGeneratorId !== undefined) {
      if (!mongoose.isValidObjectId(req.query.leadGeneratorId)) {
        return res.status(400).json({
          success: false,
          message: "leadGeneratorId must be a valid ID",
        });
      }
      filter.leadGeneratorId = req.query.leadGeneratorId;
    }
    if (req.query.month !== undefined) {
      if (req.query.date !== undefined) {
        return res.status(400).json({
          success: false,
          message: "Use either date or month, not both",
        });
      }
      if (!isValidMonth(req.query.month)) {
        return res.status(400).json({
          success: false,
          message: "month must be in YYYY-MM format",
        });
      }
      const { start, endExclusive } = getMonthRange(req.query.month);
      filter.taskDate = { $gte: start, $lt: endExclusive };
    }
    if (req.query.date !== undefined) {
      if (!isValidDateOnly(req.query.date)) {
        return res.status(400).json({
          success: false,
          message: "date must be a valid YYYY-MM-DD date",
        });
      }
      filter.taskDate = req.query.date;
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

    const tasks = await LeadGeneratorTask.find(filter)
      .populate(
        "leadGeneratorId",
        "name email phone designation department profilePhoto",
      )
      .populate("reviewedBy", "name email role")
      .populate("meetingStatusUpdatedBy", "name email role")
      .sort({ taskDate: -1, createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      total: tasks.length,
      tasks: tasks.map((task) => ({
        ...task,
        meetingStatus:
          task.status === "approved"
            ? task.meetingStatus || "pending"
            : task.meetingStatus || null,
        meetingStatusScreenshotUrl: task.meetingStatusScreenshotUrl || null,
        meetingStatusUpdatedAt: task.meetingStatusUpdatedAt || null,
        meetingStatusUpdatedBy: task.meetingStatusUpdatedBy || null,
      })),
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const reviewLeadGeneratorTask = async (req, res) => {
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

    const currentTask = await LeadGeneratorTask.findById(taskId)
      .select("status leadGeneratorId taskDate rateAtSubmission")
      .lean();
    if (!currentTask) {
      return res.status(404).json({
        success: false,
        message: "Lead submission not found",
      });
    }
    if (currentTask.status !== "pending") {
      return res.status(409).json({
        success: false,
        message: "This lead submission has already been reviewed",
      });
    }

    const [firstLeadForDate, existingApprovedLead] = await Promise.all([
      LeadGeneratorTask.findOne({
        leadGeneratorId: currentTask.leadGeneratorId,
        taskDate: currentTask.taskDate,
      })
        .sort({ createdAt: 1 })
        .select("rateAtSubmission")
        .lean(),
      normalizedStatus === "approved"
        ? LeadGeneratorTask.exists({
            leadGeneratorId: currentTask.leadGeneratorId,
            taskDate: currentTask.taskDate,
            status: "approved",
          })
        : Promise.resolve(false),
    ]);
    const dailyRate = firstLeadForDate
      ? firstLeadForDate.rateAtSubmission
      : currentTask.rateAtSubmission;

    const task = await LeadGeneratorTask.findOneAndUpdate(
      {
        _id: taskId,
        status: "pending",
      },
      {
        $set: {
          status: normalizedStatus,
          incentiveAmount:
            normalizedStatus === "approved" && !existingApprovedLead
              ? dailyRate
              : 0,
          reviewedBy: req.user.userId,
          reviewedAt: new Date(),
          reviewComment: comment ? comment.trim() : "",
          meetingStatus:
            normalizedStatus === "approved" ? "pending" : null,
        },
      },
      { new: true, runValidators: true },
    )
      .populate("leadGeneratorId", "name email role")
      .populate("reviewedBy", "name email role")
      .lean();

    if (!task) {
      const existingTask = await LeadGeneratorTask.findById(taskId)
        .select("status")
        .lean();
      if (!existingTask) {
        return res.status(404).json({
          success: false,
          message: "Lead submission not found",
        });
      }
      return res.status(409).json({
        success: false,
        message: "This lead submission has already been reviewed",
      });
    }

    return res.status(200).json({
      success: true,
      message: `Lead ${normalizedStatus} successfully`,
      data: task,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const deleteLeadGeneratorTask = async (req, res) => {
  try {
    const { taskId } = req.params;
    if (!mongoose.isValidObjectId(taskId)) {
      return res.status(400).json({
        success: false,
        message: "A valid taskId is required",
      });
    }

    const task = await LeadGeneratorTask.findByIdAndDelete(taskId)
      .select(
        "_id leadGeneratorId taskDate title status rateAtSubmission incentiveAmount reviewedBy reviewedAt reviewComment",
      )
      .populate("leadGeneratorId", "name email role")
      .populate("reviewedBy", "name email role")
      .lean();

    if (!task) {
      return res.status(404).json({
        success: false,
        message: "Lead submission not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Lead Generator submission deleted successfully",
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
  getLeadGeneratorDashboard,
  getLeadGeneratorTasks,
  getLeadGeneratorSalary,
  submitLeadGeneratorTask,
  getAdminLeadGenerators,
  getAdminApprovedLeadGeneratorLeads,
  setAdminLeadGeneratorRate,
  getTrainerLeadGeneratorTasks,
  reviewLeadGeneratorTask,
  deleteLeadGeneratorTask,
};
