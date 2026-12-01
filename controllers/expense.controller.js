const mongoose = require("mongoose");
const Expense = require("../models/expense.model");
const User = require("../models/user.model");
const Project = require("../models/project.model");
const ClientProjectAssignment = require("../models/clientProjectAssignment.model");
const Task = require("../models/task.model");
const { uploadToCloudinary } = require("../config/cloudinary");

const getIndiaYearMonth = () => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const year = Number(parts.find((part) => part.type === "year").value);
  const month = Number(parts.find((part) => part.type === "month").value);
  return { year, month };
};

const parseMonthRange = (query) => {
  const current = getIndiaYearMonth();
  const month = query.month === undefined ? current.month : Number(query.month);
  const year = query.year === undefined ? current.year : Number(query.year);

  if (
    !Number.isInteger(month) ||
    month < 1 ||
    month > 12 ||
    !Number.isInteger(year) ||
    year < 1900 ||
    year > 9999
  ) {
    return null;
  }

  const start = `${year}-${String(month).padStart(2, "0")}-01`;
  const nextMonth = new Date(Date.UTC(year, month, 1));
  const end = `${nextMonth.getUTCFullYear()}-${String(
    nextMonth.getUTCMonth() + 1,
  ).padStart(2, "0")}-01`;
  return { month, year, start, end };
};

const isValidDateOnly = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

const getAssignedTrainerIds = async (employeeId) => {
  const [clientProjectTrainerIds, projectTrainerIds, taskTrainerIds] =
    await Promise.all([
      ClientProjectAssignment.distinct("trainerId", { employeeId }),
      Project.distinct("trainerId", { assignedEmployees: employeeId }),
      Task.distinct("trainerId", { employeeId, trainerId: { $ne: null } }),
    ]);
  const trainerIds = [
    ...new Set(
      [...clientProjectTrainerIds, ...projectTrainerIds, ...taskTrainerIds]
        .filter(Boolean)
        .map((trainerId) => trainerId.toString()),
    ),
  ];

  if (trainerIds.length === 0) {
    return [];
  }

  const trainers = await User.find({
    _id: { $in: trainerIds },
    role: "trainer",
    isActive: { $ne: false },
  })
    .select("_id")
    .lean();
  return trainers.map((trainer) => trainer._id);
};

const createEmployeeExpense = async (req, res) => {
  try {
    const expense = await createExpense(req, "employee");
    if (expense.error) {
      return res.status(expense.status).json({
        success: false,
        message: expense.error,
      });
    }

    return res.status(201).json({
      success: true,
      message: "Expense submitted for trainer approval",
      data: expense,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const createTrainerExpense = async (req, res) => {
  try {
    const expense = await createExpense(req, "trainer");
    if (expense.error) {
      return res.status(expense.status).json({
        success: false,
        message: expense.error,
      });
    }

    return res.status(201).json({
      success: true,
      message: "Expense added and approved",
      data: expense,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const createExpense = async (req, role) => {
  const { title, category = "", description = "", amount, expenseDate } =
    req.body || {};
  const parsedAmount = Number(amount);

  if (
    typeof title !== "string" ||
    !title.trim() ||
    title.trim().length > 160 ||
    !Number.isFinite(parsedAmount) ||
    parsedAmount <= 0 ||
    !isValidDateOnly(expenseDate) ||
    typeof category !== "string" ||
    typeof description !== "string"
  ) {
    return {
      status: 400,
      error:
        "title, positive amount, and a valid YYYY-MM-DD expenseDate are required",
    };
  }

  let assignedTrainerIds = [];
  if (role === "employee") {
    assignedTrainerIds = await getAssignedTrainerIds(req.user.userId);
    if (assignedTrainerIds.length === 0) {
      return {
        status: 409,
        error: "No active assigned trainer found for this employee",
      };
    }
  }

  const receiptUrl = req.file
    ? await uploadToCloudinary(req.file.buffer, "expense_receipts")
    : "";
  const isTrainerExpense = role === "trainer";
  const expense = await Expense.create({
    userId: req.user.userId,
    submittedByRole: role,
    assignedTrainerIds,
    title: title.trim(),
    category: category.trim(),
    description: description.trim(),
    amount: parsedAmount,
    expenseDate,
    receiptUrl,
    status: isTrainerExpense ? "approved" : "pending",
    reviewedBy: isTrainerExpense ? req.user.userId : null,
    reviewedAt: isTrainerExpense ? new Date() : null,
  });

  await expense.populate([
    { path: "userId", select: "name email role department" },
    { path: "assignedTrainerIds", select: "name email" },
    { path: "reviewedBy", select: "name email role" },
  ]);
  return expense;
};

const getMyExpenses = async (req, res) => {
  try {
    const hasMonthFilter =
      req.query.month !== undefined || req.query.year !== undefined;
    const monthRange = hasMonthFilter ? parseMonthRange(req.query) : null;
    if (hasMonthFilter && !monthRange) {
      return res.status(400).json({
        success: false,
        message: "month must be 1-12 and year must be a valid year",
      });
    }

    const filter = { userId: req.user.userId };
    if (monthRange) {
      filter.expenseDate = {
        $gte: monthRange.start,
        $lt: monthRange.end,
      };
    }

    const expenses = await Expense.find(filter)
      .populate("reviewedBy", "name email role")
      .populate("assignedTrainerIds", "name email")
      .sort({ expenseDate: -1, createdAt: -1 });

    return res.status(200).json({
      success: true,
      ...(monthRange
        ? { month: monthRange.month, year: monthRange.year }
        : { period: "all" }),
      count: expenses.length,
      data: expenses,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getTrainerExpenseRequests = async (req, res) => {
  try {
    const monthRange = parseMonthRange(req.query);
    if (!monthRange) {
      return res.status(400).json({
        success: false,
        message: "month must be 1-12 and year must be a valid year",
      });
    }

    const status = req.query.status || "pending";
    if (!["pending", "approved", "rejected", "all"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "status must be pending, approved, rejected, or all",
      });
    }
    const filter = {
      assignedTrainerIds: req.user.userId,
      expenseDate: { $gte: monthRange.start, $lt: monthRange.end },
    };
    if (status !== "all") {
      filter.status = status;
    }

    const expenses = await Expense.find(filter)
      .populate("userId", "name email role department")
      .populate("reviewedBy", "name email role")
      .sort({ expenseDate: -1, createdAt: -1 });
    const data = expenses.map((expense) => ({
      ...expense.toObject(),
      canDelete: true,
    }));

    return res.status(200).json({
      success: true,
      month: monthRange.month,
      year: monthRange.year,
      count: expenses.length,
      data,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const reviewExpense = async (req, res, forcedStatus = null) => {
  try {
    const { expenseId } = req.params;
    const body = req.body || {};
    const status = forcedStatus || body.status;
    const { comment = "" } = body;
    if (!mongoose.isValidObjectId(expenseId)) {
      return res.status(400).json({
        success: false,
        message: "A valid expenseId is required",
      });
    }
    if (!["approved", "rejected"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "status must be approved or rejected",
      });
    }
    if (typeof comment !== "string") {
      return res.status(400).json({
        success: false,
        message: "comment must be a string",
      });
    }

    const expense = await Expense.findOneAndUpdate(
      {
        _id: expenseId,
        assignedTrainerIds: req.user.userId,
        status: "pending",
      },
      {
        $set: {
          status,
          reviewedBy: req.user.userId,
          reviewedAt: new Date(),
          reviewComment: comment.trim(),
        },
      },
      { new: true, runValidators: true },
    )
      .populate("userId", "name email role department")
      .populate("reviewedBy", "name email role");

    if (!expense) {
      return res.status(404).json({
        success: false,
        message: "Pending expense request assigned to you was not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: `Expense ${status}`,
      data: expense,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const approveExpense = (req, res) => reviewExpense(req, res, "approved");

const rejectExpense = (req, res) => reviewExpense(req, res, "rejected");

const deleteExpenseRequest = async (req, res) => {
  try {
    const { expenseId } = req.params;
    if (!mongoose.isValidObjectId(expenseId)) {
      return res.status(400).json({
        success: false,
        message: "A valid expenseId is required",
      });
    }

    const expense = await Expense.findOneAndDelete({
      _id: expenseId,
      $or: [
        {
          assignedTrainerIds: req.user.userId,
          submittedByRole: "employee",
        },
        {
          userId: req.user.userId,
          submittedByRole: "trainer",
        },
      ],
    });
    if (!expense) {
      return res.status(404).json({
        success: false,
        message: "Expense was not found or is not assigned to you",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Expense deleted",
      data: { expenseId: expense._id },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getTrainerExpenses = async (req, res) => {
  try {
    const monthRange = parseMonthRange(req.query);
    if (!monthRange) {
      return res.status(400).json({
        success: false,
        message: "month must be 1-12 and year must be a valid year",
      });
    }

    const status = req.query.status || "active";
    if (!["active", "pending", "approved", "rejected", "all"].includes(status)) {
      return res.status(400).json({
        success: false,
        message:
          "status must be active, pending, approved, rejected, or all",
      });
    }

    const statusFilter =
      status === "active"
        ? { $in: ["pending", "approved"] }
        : status === "all"
          ? null
          : status;
    const ownExpenseFilter = {
      userId: req.user.userId,
      submittedByRole: "trainer",
    };
    const assignedEmployeeExpenseFilter = {
      assignedTrainerIds: req.user.userId,
      submittedByRole: "employee",
    };
    if (statusFilter) {
      ownExpenseFilter.status = statusFilter;
      assignedEmployeeExpenseFilter.status = statusFilter;
    }

    const expenses = await Expense.find({
      expenseDate: { $gte: monthRange.start, $lt: monthRange.end },
      $or: [ownExpenseFilter, assignedEmployeeExpenseFilter],
    })
      .populate("userId", "name email role department")
      .populate("assignedTrainerIds", "name email")
      .populate("reviewedBy", "name email role")
      .sort({ expenseDate: -1, createdAt: -1 });
    const data = expenses.map((expense) => ({
      ...expense.toObject(),
      canDelete: true,
    }));

    return res.status(200).json({
      success: true,
      month: monthRange.month,
      year: monthRange.year,
      count: expenses.length,
      summary: {
        pendingCount: expenses.filter((expense) => expense.status === "pending")
          .length,
        approvedCount: expenses.filter(
          (expense) => expense.status === "approved",
        ).length,
      },
      data,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getAdminExpenses = async (req, res) => {
  try {
    const monthRange = parseMonthRange(req.query);
    if (!monthRange) {
      return res.status(400).json({
        success: false,
        message: "month must be 1-12 and year must be a valid year",
      });
    }

    const filter = {
      expenseDate: { $gte: monthRange.start, $lt: monthRange.end },
    };
    if (req.query.status !== undefined) {
      if (!["pending", "approved", "rejected"].includes(req.query.status)) {
        return res.status(400).json({
          success: false,
          message: "status must be pending, approved, or rejected",
        });
      }
      filter.status = req.query.status;
    }
    if (req.query.userId !== undefined) {
      if (!mongoose.isValidObjectId(req.query.userId)) {
        return res.status(400).json({
          success: false,
          message: "userId must be a valid ID",
        });
      }
      filter.userId = req.query.userId;
    }

    const expenses = await Expense.find(filter)
      .populate("userId", "name email role department")
      .populate("assignedTrainerIds", "name email")
      .populate("reviewedBy", "name email role")
      .sort({ expenseDate: -1, createdAt: -1 })
      .lean();

    const summary = expenses.reduce(
      (totals, expense) => {
        totals.totalAmount += expense.amount;
        if (expense.status === "approved") {
          totals.approvedCount += 1;
          totals.approvedAmount += expense.amount;
        } else if (expense.status === "pending") {
          totals.pendingCount += 1;
          totals.pendingAmount += expense.amount;
        } else if (expense.status === "rejected") {
          totals.rejectedCount += 1;
          totals.rejectedAmount += expense.amount;
        }
        return totals;
      },
      {
        totalAmount: 0,
        approvedCount: 0,
        approvedAmount: 0,
        pendingCount: 0,
        pendingAmount: 0,
        rejectedCount: 0,
        rejectedAmount: 0,
      },
    );

    return res.status(200).json({
      success: true,
      month: monthRange.month,
      year: monthRange.year,
      count: expenses.length,
      summary,
      data: expenses,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

module.exports = {
  createEmployeeExpense,
  createTrainerExpense,
  getMyExpenses,
  getTrainerExpenseRequests,
  reviewExpense,
  approveExpense,
  rejectExpense,
  deleteExpenseRequest,
  getTrainerExpenses,
  getAdminExpenses,
};
