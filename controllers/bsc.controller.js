const User = require("../models/user.model");
const { uploadToCloudinary } = require("../config/cloudinary");
const BscScore = require("../models/bscScore.model");
const BscAward = require("../models/bscAward.model");
const {
  BSC_METRICS,
  METRIC_KEYS,
  computeTotal,
  buildImprovements,
  round2,
} = require("../utils/bsc");

const parsePeriod = (source = {}) => {
  const now = new Date();
  const month = Number(source.month) || now.getMonth() + 1;
  const year = Number(source.year) || now.getFullYear();
  if (month < 1 || month > 12 || year < 2000 || year > 2100) return null;
  return { month, year };
};

const isPastMonth = ({ month, year }) => {
  const now = new Date();
  return year < now.getFullYear() ||
    (year === now.getFullYear() && month < now.getMonth() + 1);
};

const userBrief = (u) =>
  u
    ? {
        _id: u._id,
        name: u.name,
        designation: u.designation || "",
        department: u.department || "",
        role: u.role,
        profilePhoto: u.profilePhoto || "",
      }
    : null;

// Highest total first; ties share a rank.
const rankScores = (scores) => {
  const sorted = [...scores].sort(
    (a, b) => b.total - a.total || a.employee.name.localeCompare(b.employee.name),
  );
  let prevTotal = null;
  let prevRank = 0;
  return sorted.map((s, i) => {
    const rank = s.total === prevTotal ? prevRank : i + 1;
    prevTotal = s.total;
    prevRank = rank;
    return { rank, score: s };
  });
};

// ---------- Everyone: scorecard, race, Employee of the Month ----------
const getBscOverview = async (req, res) => {
  try {
    const period = parsePeriod(req.query);
    if (!period) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid month or year" });
    }

    const [scoreDocs, award, recentAwardDocs] = await Promise.all([
      BscScore.find(period)
        .populate("employee", "name designation department role profilePhoto isActive")
        .lean(),
      BscAward.findOne(period)
        .populate("employee", "name designation department role profilePhoto")
        .lean(),
      BscAward.find()
        .sort({ year: -1, month: -1 })
        .limit(6)
        .populate("employee", "name designation role profilePhoto")
        .lean(),
    ]);

    const scores = scoreDocs.filter(
      (s) => s.employee && s.employee.isActive !== false,
    );
    const ranked = rankScores(scores);

    const leaderboard = ranked.map(({ rank, score }) => ({
      rank,
      employee: userBrief(score.employee),
      total: score.total,
    }));

    const leader = leaderboard[0] || null;

    // Declared by admin, otherwise auto-picked once the month is over.
    let employeeOfTheMonth = null;
    if (award && award.employee) {
      const entry = leaderboard.find(
        (l) => String(l.employee._id) === String(award.employee._id),
      );
      employeeOfTheMonth = {
        employee: userBrief(award.employee),
        total: entry ? entry.total : null,
        declared: true,
        note: award.note || "",
      };
    } else if (leader && isPastMonth(period)) {
      employeeOfTheMonth = {
        employee: leader.employee,
        total: leader.total,
        declared: false,
        note: "",
      };
    }

    // Name and photo of whoever is logged in (admin included), for the photo upload box
    const myProfile = await User.findById(req.user.userId)
      .select("name profilePhoto designation role")
      .lean();

    // The logged-in user's own scorecard
    let me = null;
    const myIdx = ranked.findIndex(
      ({ score }) => String(score.employee._id) === String(req.user.userId),
    );
    if (myIdx !== -1) {
      const { rank, score } = ranked[myIdx];
      const above = myIdx > 0 ? ranked[myIdx - 1].score : null;
      me = {
        rank,
        totalParticipants: ranked.length,
        total: score.total,
        remarks: score.remarks || "",
        metrics: score.metrics.map((m) => {
          const def = BSC_METRICS.find((d) => d.key === m.key);
          return {
            ...m,
            label: def ? def.label : m.key,
            earned: round2((m.weight * m.achievement) / 100),
          };
        }),
        gapToLeader: leader ? round2(Math.max(0, leader.total - score.total)) : 0,
        gapToNext: above ? round2(Math.max(0, above.total - score.total)) : 0,
        isLeader: rank === 1,
        improvements: buildImprovements(score.metrics),
        lowScore: score.total < 50,
      };
    }

    res.status(200).json({
      success: true,
      period,
      metrics: BSC_METRICS.map(({ key, label }) => ({ key, label })),
      leaderboard,
      leader,
      employeeOfTheMonth,
      recentAwards: recentAwardDocs
        .filter((a) => a.employee)
        .map((a) => ({
          month: a.month,
          year: a.year,
          employee: userBrief(a.employee),
        })),
      me,
      myProfile,
    });
  } catch (error) {
    res
      .status(500)
      .json({ success: false, message: error.message || "Server error" });
  }
};

// ---------- Admin: list staff with their scores for a month ----------
const getAdminBscEntries = async (req, res) => {
  try {
    const period = parsePeriod(req.query);
    if (!period) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid month or year" });
    }

    const [staff, scores, award] = await Promise.all([
      User.find({ role: { $ne: "admin" }, isActive: { $ne: false } })
        .select("name designation department role profilePhoto")
        .sort({ name: 1 })
        .lean(),
      BscScore.find(period).lean(),
      BscAward.findOne(period).lean(),
    ]);

    const byEmployee = new Map(scores.map((s) => [String(s.employee), s]));

    res.status(200).json({
      success: true,
      period,
      metrics: BSC_METRICS.map(({ key, label }) => ({ key, label })),
      awardEmployeeId: award ? String(award.employee) : null,
      entries: staff.map((u) => {
        const s = byEmployee.get(String(u._id));
        return {
          employee: userBrief(u),
          scored: Boolean(s),
          total: s ? s.total : 0,
          remarks: s ? s.remarks : "",
          metrics: s ? s.metrics : [],
        };
      }),
    });
  } catch (error) {
    res
      .status(500)
      .json({ success: false, message: error.message || "Server error" });
  }
};

// ---------- Admin: save one employee's scorecard for a month ----------
const saveBscScore = async (req, res) => {
  try {
    const period = parsePeriod(req.body);
    const { employeeId, metrics, remarks } = req.body;

    if (!period || !employeeId || !Array.isArray(metrics)) {
      return res.status(400).json({
        success: false,
        message: "employeeId, month, year and metrics are required",
      });
    }

    const employee = await User.findOne({
      _id: employeeId,
      role: { $ne: "admin" },
    }).select("_id");
    if (!employee) {
      return res
        .status(404)
        .json({ success: false, message: "Employee not found" });
    }

    const clean = [];
    for (const key of METRIC_KEYS) {
      const m = metrics.find((x) => x && x.key === key);
      const weight = Number(m?.weight ?? 0);
      const achievement = Number(m?.achievement ?? 0);
      if (
        !Number.isFinite(weight) || weight < 0 || weight > 100 ||
        !Number.isFinite(achievement) || achievement < 0 || achievement > 100
      ) {
        return res.status(400).json({
          success: false,
          message: `Weight and achievement for "${key}" must be between 0 and 100`,
        });
      }
      clean.push({ key, weight, achievement });
    }

    const weightSum = clean.reduce((s, m) => s + m.weight, 0);
    if (Math.abs(weightSum - 100) > 0.01) {
      return res.status(400).json({
        success: false,
        message: `Weights must add up to 100 (currently ${round2(weightSum)})`,
      });
    }

    const score = await BscScore.findOneAndUpdate(
      { employee: employeeId, ...period },
      {
        $set: {
          metrics: clean,
          total: computeTotal(clean),
          remarks: (remarks || "").toString().trim(),
          updatedBy: req.user.userId,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );

    res.status(200).json({
      success: true,
      message: "Scorecard saved",
      score,
    });
  } catch (error) {
    res
      .status(500)
      .json({ success: false, message: error.message || "Server error" });
  }
};

// ---------- Admin: declare Employee of the Month ----------
// Body: { month, year, employeeId? }  – without employeeId the top scorer wins.
const declareEmployeeOfTheMonth = async (req, res) => {
  try {
    const period = parsePeriod(req.body);
    if (!period) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid month or year" });
    }

    let { employeeId } = req.body;
    if (!employeeId) {
      const top = await BscScore.findOne(period).sort({ total: -1 }).lean();
      if (!top) {
        return res.status(400).json({
          success: false,
          message: "No scorecards entered for this month yet",
        });
      }
      employeeId = top.employee;
    }

    const employee = await User.findOne({
      _id: employeeId,
      role: { $ne: "admin" },
    }).select("name");
    if (!employee) {
      return res
        .status(404)
        .json({ success: false, message: "Employee not found" });
    }

    const award = await BscAward.findOneAndUpdate(
      period,
      {
        $set: {
          employee: employee._id,
          declaredBy: req.user.userId,
          note: (req.body.note || "").toString().trim(),
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );

    res.status(200).json({
      success: true,
      message: `${employee.name} is Employee of the Month`,
      award,
    });
  } catch (error) {
    res
      .status(500)
      .json({ success: false, message: error.message || "Server error" });
  }
};

const clearEmployeeOfTheMonth = async (req, res) => {
  try {
    const period = parsePeriod(req.query);
    if (!period) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid month or year" });
    }
    await BscAward.deleteOne(period);
    res.status(200).json({ success: true, message: "Award cleared" });
  } catch (error) {
    res
      .status(500)
      .json({ success: false, message: error.message || "Server error" });
  }
};

// ---------- Any logged-in user: upload own profile photo ----------
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

const uploadMyProfilePhoto = async (req, res) => {
  try {
    const file = req.file;
    if (!file) {
      return res
        .status(400)
        .json({ success: false, message: "Please choose a photo" });
    }
    if (!/^image\/(jpeg|png|webp|gif)$/.test(file.mimetype)) {
      return res.status(400).json({
        success: false,
        message: "Only JPG, PNG, WEBP or GIF images are allowed",
      });
    }
    if (file.size > MAX_PHOTO_BYTES) {
      return res
        .status(400)
        .json({ success: false, message: "Photo must be under 5 MB" });
    }

    const url = await uploadToCloudinary(file.buffer, "user_profiles");
    const user = await User.findByIdAndUpdate(
      req.user.userId,
      { $set: { profilePhoto: url } },
      { new: true },
    ).select("name profilePhoto");
    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: "User not found" });
    }

    res.status(200).json({
      success: true,
      message: "Profile photo updated",
      profilePhoto: user.profilePhoto,
    });
  } catch (error) {
    res
      .status(500)
      .json({ success: false, message: error.message || "Server error" });
  }
};

module.exports = {
  uploadMyProfilePhoto,
  getBscOverview,
  getAdminBscEntries,
  saveBscScore,
  declareEmployeeOfTheMonth,
  clearEmployeeOfTheMonth,
};
