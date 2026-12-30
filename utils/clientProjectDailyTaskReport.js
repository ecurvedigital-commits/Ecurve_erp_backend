const ClientProjectAssignment = require("../models/clientProjectAssignment.model");
const EmployeeProjectTask = require("../models/employeeProjectTask.model");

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

const getClientProjectDailyTaskReport = async ({
  employeeId,
  trainerId,
  date,
}) => {
  const startDate = new Date(`${date}T00:00:00+05:30`);
  const endDate = new Date(startDate.getTime() + 24 * 60 * 60 * 1000);
  const assignmentFilter = { employeeId };
  if (trainerId) {
    assignmentFilter.trainerId = trainerId;
  }

  const assignments = await ClientProjectAssignment.find(assignmentFilter)
    .populate(
      "clientProjectId",
      "clientName projectName completionPercentage completedAt",
    )
    .populate("employeeId", "name email designation department profilePhoto")
    .lean();

  const projectIds = [
    ...new Set(
      assignments
        .filter((assignment) => assignment.clientProjectId)
        .map((assignment) => assignment.clientProjectId._id.toString()),
    ),
  ];
  const assignmentIds = assignments.map((assignment) => assignment._id);

  const [teamAssignments, tasks] = await Promise.all([
    projectIds.length
      ? ClientProjectAssignment.find({
          clientProjectId: { $in: projectIds },
        })
          .populate(
            "employeeId",
            "name email designation department profilePhoto",
          )
          .lean()
      : [],
    assignmentIds.length
      ? EmployeeProjectTask.find({
          assignmentId: { $in: assignmentIds },
          employeeId,
          createdAt: { $gte: startDate, $lt: endDate },
          ...(trainerId ? { trainerId } : {}),
        })
          .select(
            "assignmentId employeeId title description screenshotUrl screenshotUrls createdAt",
          )
          .populate(
            "employeeId",
            "name email designation department profilePhoto",
          )
          .sort({ createdAt: -1 })
          .lean()
      : [],
  ]);

  const teamMembersByProject = new Map();
  for (const assignment of teamAssignments) {
    if (!assignment.clientProjectId || !assignment.employeeId) {
      continue;
    }

    const projectId = assignment.clientProjectId.toString();
    if (!teamMembersByProject.has(projectId)) {
      teamMembersByProject.set(projectId, []);
    }

    const members = teamMembersByProject.get(projectId);
    const employeeIdString = assignment.employeeId._id.toString();
    if (!members.some((member) => member._id.toString() === employeeIdString)) {
      members.push(assignment.employeeId);
    }
  }

  const tasksByAssignment = new Map();
  for (const task of tasks) {
    const assignmentId = task.assignmentId.toString();
    if (!tasksByAssignment.has(assignmentId)) {
      tasksByAssignment.set(assignmentId, []);
    }
    tasksByAssignment.get(assignmentId).push(task);
  }

  const projects = assignments
    .filter((assignment) => assignment.clientProjectId)
    .map((assignment) => {
      const assignmentTasks =
        tasksByAssignment.get(assignment._id.toString()) || [];
      const projectId = assignment.clientProjectId._id.toString();
      const assignedEmployees = teamMembersByProject.get(projectId) || [];

      return {
        assignmentId: assignment._id,
        clientProject: assignment.clientProjectId,
        assignedEmployees,
        assignedEmployeeCount: assignedEmployees.length,
        taskCount: assignmentTasks.length,
        hasTasksToday: assignmentTasks.length > 0,
        status: assignmentTasks.length > 0 ? "tasks_uploaded" : "no_tasks_today",
        message:
          assignmentTasks.length > 0
            ? `${assignmentTasks.length} task${
                assignmentTasks.length === 1 ? "" : "s"
              } uploaded today`
            : "No tasks uploaded today",
        tasks: assignmentTasks,
      };
    });

  const noTaskProjects = projects
    .filter((project) => !project.hasTasksToday)
    .map((project) => ({
      clientProject: project.clientProject,
      assignedEmployees: project.assignedEmployees,
      assignedEmployeeCount: project.assignedEmployeeCount,
    }));
  const employee = assignments.find(
    (assignment) => assignment.employeeId,
  )?.employeeId;
  const totalTasks = projects.reduce(
    (total, project) => total + project.taskCount,
    0,
  );

  return {
    date,
    employee: employee || null,
    totalProjects: projects.length,
    totalTasks,
    projectsWithTasks: projects.filter((project) => project.hasTasksToday)
      .length,
    projectsWithoutTasks: noTaskProjects.length,
    projects,
    noTaskProjects,
  };
};

module.exports = {
  getIndiaDate,
  isValidDateOnly,
  getClientProjectDailyTaskReport,
};
