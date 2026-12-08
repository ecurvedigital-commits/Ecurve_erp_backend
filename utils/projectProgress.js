const ClientProject = require("../models/clientProject.model");
const EmployeeProjectTask = require("../models/employeeProjectTask.model");

const PERCENT_PER_TASK = 5;
// Only the trainer can mark a project 100% (completed).
const MAX_AUTO_PERCENT = 90;

// Raises progress to match the uploaded tasks. It never lowers a value the
// trainer set, and never touches a completed project.
const raiseProgress = (projectId, taskCount) =>
  ClientProject.updateOne(
    { _id: projectId, completionPercentage: { $not: { $gte: 100 } } },
    {
      $max: {
        completionPercentage: Math.min(
          taskCount * PERCENT_PER_TASK,
          MAX_AUTO_PERCENT,
        ),
      },
    },
  );

const syncProjectProgress = async (projectId) =>
  raiseProgress(
    projectId,
    await EmployeeProjectTask.countDocuments({ clientProjectId: projectId }),
  );

// Covers tasks uploaded before progress was linked to them.
const syncAllProjectProgress = async () => {
  const counts = await EmployeeProjectTask.aggregate([
    { $group: { _id: "$clientProjectId", count: { $sum: 1 } } },
  ]);
  await Promise.all(counts.map(({ _id, count }) => raiseProgress(_id, count)));
};

module.exports = { syncProjectProgress, syncAllProjectProgress };
