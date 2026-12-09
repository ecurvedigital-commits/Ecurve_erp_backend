const ClientProject = require("../models/clientProject.model");
const ClientProjectAssignment = require("../models/clientProjectAssignment.model");
const EmployeeProjectTask = require("../models/employeeProjectTask.model");
const { isValidMonth } = require("../utils/projectOnboardingTarget");

const indiaDate = (date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

// Every client project with the tasks employees uploaded in one month (India
// time). Projects with tasks come first.
const getMonthlyProjectReport = async (req, res) => {
  try {
    const month = req.query.month || indiaDate(new Date()).slice(0, 7);
    if (!isValidMonth(month)) {
      return res.status(400).json({
        success: false,
        message: "month must be in YYYY-MM format",
      });
    }

    const [year, monthNumber] = month.split("-").map(Number);
    const start = new Date(`${month}-01T00:00:00+05:30`);
    const nextMonth = new Date(Date.UTC(year, monthNumber, 1))
      .toISOString()
      .slice(0, 7);
    const end = new Date(`${nextMonth}-01T00:00:00+05:30`);

    const [projects, tasks, assignments] = await Promise.all([
      ClientProject.find().lean(),
      EmployeeProjectTask.find({ createdAt: { $gte: start, $lt: end } })
        .populate("employeeId", "name designation")
        .sort({ createdAt: 1 })
        .lean(),
      ClientProjectAssignment.find()
        .populate("employeeId", "name designation")
        .lean(),
    ]);

    const byProject = new Map(
      projects.map((project) => [
        String(project._id),
        {
          _id: project._id,
          projectName: project.projectName,
          clientName: project.clientName,
          category: project.category || null,
          description: project.description || "",
          completionPercentage: project.completionPercentage || 0,
          employees: new Map(),
          tasks: [],
        },
      ]),
    );
    const addEmployee = (project, employee) => {
      if (employee) project.employees.set(String(employee._id), employee);
    };

    assignments.forEach((assignment) => {
      const project = byProject.get(String(assignment.clientProjectId));
      if (project) addEmployee(project, assignment.employeeId);
    });
    tasks.forEach((task) => {
      const project = byProject.get(String(task.clientProjectId));
      if (!project) return; // the project was deleted
      addEmployee(project, task.employeeId);
      project.tasks.push({
        _id: task._id,
        title: task.title,
        description: task.description,
        screenshotUrl: task.screenshotUrl || "",
        createdAt: task.createdAt,
        date: indiaDate(task.createdAt),
        employeeName: task.employeeId?.name || "Deleted employee",
      });
    });

    const data = [...byProject.values()]
      .map((project) => ({
        ...project,
        employees: [...project.employees.values()],
        taskCount: project.tasks.length,
        activeDays: new Set(project.tasks.map((task) => task.date)).size,
      }))
      .sort(
        (a, b) =>
          b.taskCount - a.taskCount ||
          a.projectName.localeCompare(b.projectName),
      );

    return res.status(200).json({ success: true, month, data });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

module.exports = { getMonthlyProjectReport };
