const mongoose = require("mongoose");
const ClientProject = require("../models/clientProject.model");
const ProjectRevenue = require("../models/projectRevenue.model");

const parsePeriod = (source = {}) => {
  const now = new Date();
  const month = Number(source.month ?? now.getMonth() + 1);
  const year = Number(source.year ?? now.getFullYear());
  if (!Number.isInteger(month) || month < 1 || month > 12) return null;
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return null;
  return { month, year };
};

// All projects with the amount entered for the selected month, the month's
// total and a 12-month turnover series for the selected year.
const getProjectRevenue = async (req, res) => {
  try {
    const period = parsePeriod(req.query);
    if (!period) {
      return res
        .status(400)
        .json({ success: false, message: "Valid month (1-12) and year are required" });
    }
    const { month, year } = period;

    const [projects, monthRows, yearRows] = await Promise.all([
      ClientProject.find({}, "clientName projectName category completionPercentage")
        .sort({ clientName: 1, projectName: 1 })
        .lean(),
      ProjectRevenue.find({ month, year }).lean(),
      ProjectRevenue.aggregate([
        { $match: { year } },
        { $group: { _id: "$month", total: { $sum: "$amount" } } },
      ]),
    ]);

    const byProject = new Map(monthRows.map((r) => [String(r.project), r]));
    const rows = projects.map((p) => {
      const entry = byProject.get(String(p._id));
      return {
        projectId: p._id,
        clientName: p.clientName,
        projectName: p.projectName,
        category: p.category,
        completionPercentage: p.completionPercentage ?? 0,
        amount: entry ? entry.amount : null,
        note: entry?.note || "",
      };
    });

    const monthlyTotals = Array.from({ length: 12 }, (_, i) => ({
      month: i + 1,
      total: 0,
    }));
    yearRows.forEach((r) => {
      monthlyTotals[r._id - 1].total = r.total;
    });

    return res.status(200).json({
      success: true,
      data: {
        month,
        year,
        projects: rows,
        monthTotal: monthlyTotals[month - 1].total,
        yearTotal: monthlyTotals.reduce((s, m) => s + m.total, 0),
        monthlyTotals,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message || "Server error" });
  }
};

// Bulk save: body { month, year, entries: [{ projectId, amount, note }] }.
// A blank/null amount removes that project's entry for the month.
const saveProjectRevenue = async (req, res) => {
  try {
    const period = parsePeriod(req.body);
    if (!period) {
      return res
        .status(400)
        .json({ success: false, message: "Valid month (1-12) and year are required" });
    }
    const { month, year } = period;
    const entries = Array.isArray(req.body?.entries) ? req.body.entries : null;
    if (!entries) {
      return res.status(400).json({ success: false, message: "entries array is required" });
    }

    const ops = [];
    for (const e of entries) {
      if (!mongoose.isValidObjectId(e?.projectId)) {
        return res.status(400).json({ success: false, message: "Invalid projectId in entries" });
      }
      const filter = { project: e.projectId, month, year };
      if (e.amount === null || e.amount === undefined || e.amount === "") {
        ops.push({ deleteOne: { filter } });
        continue;
      }
      const amount = Number(e.amount);
      if (!Number.isFinite(amount) || amount < 0) {
        return res
          .status(400)
          .json({ success: false, message: "Amount must be a non-negative number" });
      }
      ops.push({
        updateOne: {
          filter,
          update: {
            $set: {
              amount,
              note: typeof e.note === "string" ? e.note.trim() : "",
              updatedBy: req.user?.userId,
            },
          },
          upsert: true,
        },
      });
    }

    if (ops.length) await ProjectRevenue.bulkWrite(ops);
    return getProjectRevenue({ query: { month, year } }, res);
  } catch (error) {
    res.status(500).json({ success: false, message: error.message || "Server error" });
  }
};

module.exports = { getProjectRevenue, saveProjectRevenue };
