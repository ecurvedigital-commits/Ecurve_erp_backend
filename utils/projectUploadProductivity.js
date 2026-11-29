const ClientProjectAssignment = require("../models/clientProjectAssignment.model");
const EmployeeProjectTask = require("../models/employeeProjectTask.model");

const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;
const DAILY_PROJECT_TARGET = 3;

const getIndiaDate = (date = new Date()) => {
  const dateParts = {};
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  for (const part of parts) {
    if (part.type !== "literal") {
      dateParts[part.type] = part.value;
    }
  }

  return `${dateParts.year}-${dateParts.month}-${dateParts.day}`;
};

const addDays = (date, count) => {
  const result = new Date(`${date}T00:00:00.000Z`);
  result.setUTCDate(result.getUTCDate() + count);
  return result.toISOString().slice(0, 10);
};

const getPeriodSummary = (dailyBreakdown, startDate, endDate) => {
  const days = dailyBreakdown.filter(
    (day) =>
      day.date >= startDate &&
      day.date <= endDate &&
      day.assignedProjects > 0,
  );
  const daysMet = days.filter((day) => day.targetMet).length;

  return {
    periodStart: startDate,
    periodEnd: endDate,
    assignedDays: days.length,
    targetMetDays: daysMet,
    targetMissedDays: days.length - daysMet,
    productivityPercent: days.length
      ? Math.round((daysMet / days.length) * 100)
      : 0,
    score: days.reduce((total, day) => total + day.score, 0),
    dailyBreakdown: days.map(
      ({ date, assignedProjects, targetMet, score }) => ({
        date,
        assignedProjects,
        targetMet,
        score,
      }),
    ),
  };
};

const buildEmployeeProductivity = ({
  employeeId,
  employee,
  assignments,
  taskCounts,
  dates,
  today,
  weekStart,
  monthStart,
}) => {
  const employeeAssignments = assignments.filter(
    (assignment) =>
      assignment.employeeId &&
      assignment.employeeId._id &&
      assignment.employeeId._id.toString() === employeeId,
  );
  const projectAssignments = employeeAssignments.filter(
    (assignment) => assignment.clientProjectId,
  );
  const completedProjects = projectAssignments.filter(
    (assignment) => assignment.clientProjectId.completionPercentage >= 100,
  ).length;

  const dailyBreakdown = dates.map((date) => {
    const activeAssignments = employeeAssignments.filter((assignment) => {
      const assignmentStart = getIndiaDate(assignment.createdAt);
      const clientProject = assignment.clientProjectId;
      if (!clientProject || assignmentStart > date) {
        return false;
      }

      if (
        clientProject.completionPercentage === undefined ||
        clientProject.completionPercentage === null ||
        clientProject.completionPercentage < 100
      ) {
        return true;
      }

      const completedAt = clientProject.completedAt || clientProject.updatedAt;
      return !completedAt || getIndiaDate(completedAt) >= date;
    });

    const projectResults = activeAssignments.map((assignment) => {
      const projectId = assignment.clientProjectId._id.toString();
      const taskCount =
        taskCounts.get(`${employeeId}:${projectId}:${date}`) || 0;
      const targetMet = taskCount >= DAILY_PROJECT_TARGET;

      return {
        clientProject: assignment.clientProjectId,
        taskCount,
        targetMet,
        score: targetMet ? 1 : -1,
      };
    });

    const score = projectResults.reduce(
      (total, project) => total + project.score,
      0,
    );

    return {
      date,
      assignedProjects: projectResults.length,
      targetMet:
        projectResults.length > 0
          ? projectResults.every((project) => project.targetMet)
          : null,
      metProjects: projectResults.filter((project) => project.targetMet).length,
      missedProjects: projectResults.filter((project) => !project.targetMet)
        .length,
      score,
      status:
        projectResults.length === 0
          ? "no_projects"
          : score > 0
            ? "positive"
            : score < 0
              ? "negative"
              : "neutral",
      projects: projectResults,
    };
  });

  const todayProductivity =
    dailyBreakdown.find((day) => day.date === today) || {
      date: today,
      assignedProjects: 0,
      targetMet: null,
      metProjects: 0,
      missedProjects: 0,
      score: 0,
      status: "no_projects",
      projects: [],
    };

  return {
    employeeId,
    employee,
    targetTasksPerProjectPerDay: DAILY_PROJECT_TARGET,
    projectSummary: {
      totalAssignedProjects: projectAssignments.length,
      completedProjects,
      remainingProjects: projectAssignments.length - completedProjects,
    },
    daily: todayProductivity,
    weekly: getPeriodSummary(dailyBreakdown, weekStart, today),
    monthly: getPeriodSummary(dailyBreakdown, monthStart, today),
  };
};

const getProjectUploadProductivity = async ({ employeeId, trainerId }) => {
  const today = getIndiaDate();
  const todayDate = new Date(`${today}T00:00:00.000Z`);
  const daysFromMonday = (todayDate.getUTCDay() + 6) % 7;
  const weekStart = addDays(today, -daysFromMonday);
  const monthStart = `${today.slice(0, 7)}-01`;
  const queryStart = weekStart < monthStart ? weekStart : monthStart;
  const queryStartAt = new Date(`${queryStart}T00:00:00+05:30`);
  const queryEndAt = new Date(
    `${addDays(today, 1)}T00:00:00+05:30`,
  );

  const assignmentFilter = { createdAt: { $lt: queryEndAt } };
  if (employeeId) {
    assignmentFilter.employeeId = employeeId;
  }
  if (trainerId) {
    assignmentFilter.trainerId = trainerId;
  }

  const assignments = await ClientProjectAssignment.find(assignmentFilter)
    .populate(
      "clientProjectId",
      "clientName projectName completionPercentage completedAt updatedAt",
    )
    .populate("employeeId", "name email designation department profilePhoto")
    .lean();

  const assignedEmployeeIds = [
    ...new Set(
      assignments
        .filter((assignment) => assignment.employeeId)
        .map((assignment) => assignment.employeeId._id.toString()),
    ),
  ];
  if (employeeId && assignedEmployeeIds.length === 0) {
    assignedEmployeeIds.push(employeeId.toString());
  }

  const taskFilter = {
    employeeId: { $in: assignedEmployeeIds },
    createdAt: { $gte: queryStartAt, $lt: queryEndAt },
  };
  if (trainerId) {
    taskFilter.trainerId = trainerId;
  }

  const tasks = assignedEmployeeIds.length
    ? await EmployeeProjectTask.find(taskFilter)
        .select("employeeId clientProjectId createdAt")
        .lean()
    : [];
  const taskCounts = new Map();
  for (const task of tasks) {
    const taskEmployeeId = task.employeeId.toString();
    const projectId = task.clientProjectId.toString();
    const date = getIndiaDate(task.createdAt);
    const key = `${taskEmployeeId}:${projectId}:${date}`;
    taskCounts.set(key, (taskCounts.get(key) || 0) + 1);
  }

  const dates = [];
  for (let date = queryStart; date <= today; date = addDays(date, 1)) {
    dates.push(date);
  }

  const employees = new Map();
  for (const assignment of assignments) {
    if (!assignment.employeeId) {
      continue;
    }

    const assignedEmployeeId = assignment.employeeId._id.toString();
    if (!employees.has(assignedEmployeeId)) {
      employees.set(assignedEmployeeId, assignment.employeeId);
    }
  }
  if (employeeId && !employees.has(employeeId.toString())) {
    employees.set(employeeId.toString(), null);
  }

  return [...employees.entries()].map(([id, employee]) =>
    buildEmployeeProductivity({
      employeeId: id,
      employee,
      assignments,
      taskCounts,
      dates,
      today,
      weekStart,
      monthStart,
    }),
  );
};

module.exports = {
  getProjectUploadProductivity,
};
