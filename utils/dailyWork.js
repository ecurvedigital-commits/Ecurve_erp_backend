const Task = require("../models/task.model");
const EmployeeProjectTask = require("../models/employeeProjectTask.model");
const DailyWorkReport = require("../models/dailyWorkReport.model");
const MeetingCoordinatorTask = require("../models/meetingCoordinatorTask.model");
const LeadGeneratorTask = require("../models/leadGeneratorTask.model");
const MarketingSubmission = require("../models/marketingSubmission.model");
const ContentCreatorVideo = require("../models/contentCreatorVideo.model");
const ClientProjectAssignment = require("../models/clientProjectAssignment.model");
const Subtask = require("../models/subtask.model");
require("../models/clientProject.model");
require("../models/contentCreatorTask.model");

// Roles that may punch out without reporting any work.
const TASK_EXEMPT_ROLES = ["trainer", "admin"];
// An employee needs work on this many projects (fewer if assigned fewer).
const MIN_PROJECTS = 2;

const getIndiaDateOf = (value) =>
  new Date(value).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

const getIndiaDayRange = (date) => {
  const start = new Date(`${date}T00:00:00+05:30`);
  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
};

const images = (list, single) =>
  (list?.length ? list : [single]).filter(Boolean);

// Every piece of work uploaded between start and end, from all panels.
// Pass userId to limit it to one person.
const collectDailyWork = async ({ start, end, userId }) => {
  const range = { $gte: start, $lt: end };
  const own = (field) => (userId ? { [field]: userId } : {});

  const [
    subtasks,
    projectTasks,
    reports,
    tasks,
    meetings,
    leads,
    marketing,
    videos,
  ] = await Promise.all([
      Subtask.find({ completedAt: range, ...own("employeeId") })
        .populate("clientProjectId", "clientName projectName")
        .lean(),
      EmployeeProjectTask.find({ createdAt: range, ...own("employeeId") })
        .populate("clientProjectId", "clientName projectName")
        .lean(),
      DailyWorkReport.find({ createdAt: range, ...own("userId") }).lean(),
      Task.find({
        submissions: {
          $elemMatch: { submittedAt: range, ...own("employeeId") },
        },
      }).lean(),
      MeetingCoordinatorTask.find({
        createdAt: range,
        ...own("coordinatorId"),
      }).lean(),
      LeadGeneratorTask.find({
        createdAt: range,
        ...own("leadGeneratorId"),
      }).lean(),
      MarketingSubmission.find({
        createdAt: range,
        ...own("marketingEmployeeId"),
      }).lean(),
      ContentCreatorVideo.find({ submittedAt: range, ...own("creatorId") })
        .populate("taskId")
        .lean(),
    ]);

  const entries = [];
  const add = (entry) =>
    entries.push({ description: "", images: [], link: "", ...entry });

  const projectLabel = (project) =>
    project
      ? `${project.projectName} (${project.clientName})`
      : "Client project";
  const projectKey = (project) => project && String(project._id);

  for (const item of subtasks) {
    add({
      userId: String(item.employeeId),
      projectId: projectKey(item.clientProjectId),
      project: projectLabel(item.clientProjectId),
      title: `Subtask: ${item.title}`,
      description: item.note || item.details,
      images: images(item.screenshotUrls),
      link: item.link,
      at: item.completedAt,
    });
  }
  for (const item of projectTasks) {
    add({
      userId: String(item.employeeId),
      projectId: projectKey(item.clientProjectId),
      project: projectLabel(item.clientProjectId),
      title: item.title,
      description: item.description,
      images: images(item.screenshotUrls, item.screenshotUrl),
      at: item.createdAt,
    });
  }
  for (const item of reports) {
    add({
      userId: String(item.userId),
      project: item.projectName,
      title: item.title,
      description: item.description,
      images: images(item.screenshotUrls),
      at: item.createdAt,
    });
  }
  for (const task of tasks) {
    for (const submission of task.submissions) {
      const at = submission.submittedAt;
      if (!(at >= start && at < end)) continue;
      if (userId && String(submission.employeeId) !== String(userId)) continue;
      add({
        userId: String(submission.employeeId),
        project: task.projectName,
        title: submission.title || task.title,
        description: submission.description,
        images: images(submission.imageUrls, submission.imageUrl),
        at,
      });
    }
  }
  for (const item of meetings) {
    add({
      userId: String(item.coordinatorId),
      project: `Meeting coordination - ${item.taskType.replace(/_/g, " ")}`,
      title: `${item.title} (count: ${item.count})`,
      description: item.description,
      images: images(item.screenshotUrls, item.screenshotUrl),
      at: item.createdAt,
    });
  }
  for (const item of leads) {
    add({
      userId: String(item.leadGeneratorId),
      project: "Lead generation",
      title: item.title,
      description: item.description,
      images: images([], item.screenshotUrl),
      at: item.createdAt,
    });
  }
  for (const item of marketing) {
    add({
      userId: String(item.marketingEmployeeId),
      project: "Marketing",
      title: `${item.channel}: ${item.emailsSent} emails, ${item.whatsappMessagesSent} WhatsApp`,
      description: item.description,
      images: images([], item.attachmentUrl),
      at: item.createdAt,
    });
  }
  for (const item of videos) {
    add({
      userId: String(item.creatorId),
      project: item.taskId?.clientName || "Content creation",
      title: item.taskId?.title || "Video submitted",
      link: item.videoUrl,
      at: item.submittedAt,
    });
  }

  return entries.sort((first, second) => first.at - second.at);
};

// Sends the 409 itself and returns true when punch-out must be refused.
const blockPunchOutWithoutWork = async (req, res, attendance) => {
  if (TASK_EXEMPT_ROLES.includes(req.user.role)) return false;

  // Work counts from the start of the punch-in day, so a shift that crosses
  // midnight can still be closed.
  const day = getIndiaDateOf(attendance.punchInTime);
  const userId = attendance.userId;
  const refuse = (code, message, extra) => {
    res.status(409).json({ success: false, code, message, ...extra });
    return true;
  };

  const openSubtasks = await Subtask.countDocuments({
    employeeId: userId,
    status: "open",
    dueDate: { $lte: day },
  });
  if (openSubtasks) {
    return refuse(
      "SUBTASKS_OPEN",
      `You cannot punch out: ${openSubtasks} subtask(s) still open. Complete them with a screenshot, or mark them ongoing if you have not used the carry forward.`,
    );
  }

  const [entries, assignments] = await Promise.all([
    collectDailyWork({
      start: getIndiaDayRange(day).start,
      end: new Date(Date.now() + 1000),
      userId,
    }),
    req.user.role === "employee"
      ? ClientProjectAssignment.find({ employeeId: userId })
          .populate("clientProjectId", "completionPercentage")
          .lean()
      : [],
  ]);

  const worked = new Set(entries.map((entry) => entry.projectId).filter(Boolean));
  const active = assignments.filter(
    (item) =>
      item.clientProjectId &&
      !(item.clientProjectId.completionPercentage >= 100),
  );
  const required = Math.min(MIN_PROJECTS, active.length);

  if (required && worked.size < required) {
    return refuse(
      "TASK_REQUIRED",
      `Add tasks on at least ${required} project(s) before you punch out (${worked.size} of ${required} done).`,
      {
        needsProject: true,
        pendingAssignmentIds: active
          .filter((item) => !worked.has(String(item.clientProjectId._id)))
          .map((item) => String(item._id)),
      },
    );
  }
  if (!entries.length) {
    return refuse("TASK_REQUIRED", "Add today's task before you punch out.");
  }
  return false;
};

module.exports = {
  TASK_EXEMPT_ROLES,
  getIndiaDateOf,
  getIndiaDayRange,
  collectDailyWork,
  blockPunchOutWithoutWork,
};
