const mongoose = require("mongoose");
const Attendance = require("../models/attendance.model");
const User = require("../models/user.model");
const DailyWorkReport = require("../models/dailyWorkReport.model");
const EmployeeProjectTask = require("../models/employeeProjectTask.model");
const ClientProjectAssignment = require("../models/clientProjectAssignment.model");
const Subtask = require("../models/subtask.model");
const { uploadToCloudinary } = require("../config/cloudinary");
const { syncProjectProgress } = require("../utils/projectProgress");
const {
  getIndiaDateOf,
  getIndiaDayRange,
  collectDailyWork,
} = require("../utils/dailyWork");
const { isValidDateOnly } = require("../utils/clientProjectDailyTaskReport");
const { writeDailyWorkPdf } = require("../utils/dailyWorkPdf");

const fail = (res, error) =>
  res
    .status(500)
    .json({ success: false, message: error.message || "Server error" });

const getMyProjectOptions = async (req, res) => {
  try {
    const assignments = await ClientProjectAssignment.find({
      employeeId: req.user.userId,
    })
      .populate("clientProjectId", "clientName projectName completedAt")
      .lean();

    return res.json({
      success: true,
      projects: assignments
        .filter((item) => item.clientProjectId)
        .filter((item) => !item.clientProjectId.completedAt)
        .map((item) => ({
          assignmentId: item._id,
          projectName: item.clientProjectId.projectName,
          clientName: item.clientProjectId.clientName,
        })),
    });
  } catch (error) {
    return fail(res, error);
  }
};

const submitDailyWork = async (req, res) => {
  try {
    const { assignmentId, projectName, title, description } = req.body || {};
    const text = (value) => (typeof value === "string" ? value.trim() : "");

    let assignment = null;
    if (assignmentId) {
      assignment = mongoose.isValidObjectId(assignmentId)
        ? await ClientProjectAssignment.findOne({
            _id: assignmentId,
            employeeId: req.user.userId,
          })
        : null;
      if (!assignment) {
        return res.status(404).json({
          success: false,
          message: "Assigned client project not found",
        });
      }
    }

    if (
      !text(title) ||
      !text(description) ||
      (!assignment && !text(projectName))
    ) {
      return res.status(400).json({
        success: false,
        message: "Project, title and description are required",
      });
    }

    const files = req.files || [];
    if (!files.length) {
      return res.status(400).json({
        success: false,
        message: "At least one screenshot is required",
      });
    }
    const screenshotUrls = await Promise.all(
      files.map((file) =>
        uploadToCloudinary(file.buffer, "daily_work_reports"),
      ),
    );

    let data;
    if (assignment) {
      data = await EmployeeProjectTask.create({
        assignmentId: assignment._id,
        clientProjectId: assignment.clientProjectId,
        employeeId: assignment.employeeId,
        trainerId: assignment.trainerId,
        title: text(title),
        description: text(description),
        screenshotUrl: screenshotUrls[0],
        screenshotUrls,
      });
      await syncProjectProgress(assignment.clientProjectId).catch((error) =>
        console.error("Project progress update failed:", error.message),
      );
    } else {
      data = await DailyWorkReport.create({
        userId: req.user.userId,
        projectName: text(projectName),
        title: text(title),
        description: text(description),
        screenshotUrls,
      });
    }

    return res
      .status(201)
      .json({ success: true, message: "Task added", data });
  } catch (error) {
    return fail(res, error);
  }
};

// Only our own Cloudinary files are fetched; pdfkit needs JPEG or PNG.
const loadImage = async (url) => {
  const source = new URL(url);
  if (source.protocol !== "https:" || source.hostname !== "res.cloudinary.com") {
    throw new Error("Unsupported image host");
  }
  const response = await fetch(
    url.replace("/upload/", "/upload/f_jpg,q_auto,w_1200,c_limit/"),
    { signal: AbortSignal.timeout(20000) },
  );
  if (!response.ok) throw new Error(`Image request failed: ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
};

const formatTime = (value) =>
  value
    ? new Date(value).toLocaleTimeString("en-US", {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "-";

// Everyone who worked or punched in on the date, admins excluded.
const getReportEmployees = async (date, employeeId) => {
  const { start, end } = getIndiaDayRange(date);
  const [year, month, day] = date.split("-").map(Number);
  const monthName = new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString(
    "en-US",
    { month: "long", timeZone: "UTC" },
  );

  const [entries, subtasks, attendance] = await Promise.all([
    collectDailyWork({ start, end, userId: employeeId }),
    // Assigned on this date, or finished on it.
    Subtask.find({
      $or: [{ assignedDate: date }, { completedAt: { $gte: start, $lt: end } }],
      ...(employeeId ? { employeeId } : {}),
    })
      .populate("clientProjectId", "clientName projectName")
      .populate("trainerId", "name")
      .sort({ createdAt: 1 })
      .lean(),
    Attendance.find({
      year,
      month: monthName,
      date: day,
      ...(employeeId ? { userId: employeeId } : {}),
    }).lean(),
  ]);

  const ids = [
    ...new Set([
      ...entries.map((entry) => entry.userId),
      ...attendance.map((record) => String(record.userId)),
      ...subtasks.map((item) => String(item.employeeId)),
    ]),
  ];
  const users = await User.find({ _id: { $in: ids }, role: { $ne: "admin" } })
    .select("name role designation")
    .sort({ name: 1 })
    .lean();

  return users.map((user) => {
    const id = String(user._id);
    const record = attendance.find((item) => String(item.userId) === id);
    return {
      userId: id,
      name: user.name,
      designation: user.designation || user.role.replace(/_/g, " "),
      punchIn: formatTime(record?.punchInTime),
      punchOut: formatTime(record?.punchOutTime),
      subtasks: subtasks
        .filter((item) => String(item.employeeId) === id)
        .map((item) => ({
          title: item.title,
          details: item.details,
          project: item.clientProjectId
            ? `${item.clientProjectId.projectName} (${item.clientProjectId.clientName})`
            : "Deleted project",
          trainerName: item.trainerId?.name || "",
          assignedDate: item.assignedDate,
          dueDate: item.dueDate,
          status:
            item.status === "completed"
              ? `Completed on ${getIndiaDateOf(item.completedAt)}`
              : item.dueDate < getIndiaDateOf(new Date())
                ? "Overdue"
                : item.carriedForward
                  ? "Ongoing"
                  : "Pending",
        })),
      entries: entries
        .filter((entry) => entry.userId === id)
        .map((entry) => ({ ...entry, time: formatTime(entry.at) })),
    };
  });
};

const readReportQuery = (req, res) => {
  const date = req.query.date || getIndiaDateOf(new Date());
  const { employeeId } = req.query;
  if (
    !isValidDateOnly(date) ||
    (employeeId && !mongoose.isValidObjectId(employeeId))
  ) {
    res.status(400).json({
      success: false,
      message: "date must be YYYY-MM-DD and employeeId must be valid",
    });
    return null;
  }
  return { date, employeeId };
};

const getDailyWorkReport = async (req, res) => {
  try {
    const query = readReportQuery(req, res);
    if (!query) return;
    const employees = await getReportEmployees(query.date, query.employeeId);
    return res.json({ success: true, date: query.date, employees });
  } catch (error) {
    return fail(res, error);
  }
};

const downloadDailyWorkPdf = async (req, res) => {
  try {
    const query = readReportQuery(req, res);
    if (!query) return;
    const employees = await getReportEmployees(query.date, query.employeeId);

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="daily-work-report-${query.date}.pdf"`,
    );
    await writeDailyWorkPdf(res, { date: query.date, employees, loadImage });
  } catch (error) {
    if (res.headersSent) {
      console.error("Daily work PDF failed:", error.message);
      return res.destroy();
    }
    return fail(res, error);
  }
};

module.exports = {
  getMyProjectOptions,
  submitDailyWork,
  getDailyWorkReport,
  downloadDailyWorkPdf,
};
