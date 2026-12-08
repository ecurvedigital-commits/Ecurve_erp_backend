const EmployeeProjectTask = require("../models/employeeProjectTask.model");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/user.model");
const Project = require("../models/project.model");
const ClientProject = require("../models/clientProject.model");
const Salary = require("../models/salary");
const Attendance = require("../models/attendance.model");
const Task = require("../models/task.model");
const ContentCreatorContract = require("../models/contentCreatorContract.model");
const ContentCreatorTask = require("../models/contentCreatorTask.model");
const ContentCreatorVideo = require("../models/contentCreatorVideo.model");
const ProjectOnboardingTarget = require("../models/projectOnboardingTarget.model");
const { PROJECT_CATEGORY_KEYS } = require("../utils/projectCategories");
const ClientProjectAssignment = require("../models/clientProjectAssignment.model");
const { uploadToCloudinary } = require("../config/cloudinary");
const {
  getProjectUploadProductivity,
} = require("../utils/projectUploadProductivity");
const {
  getIndiaDate,
  isValidDateOnly,
  getClientProjectDailyTaskReport,
} = require("../utils/clientProjectDailyTaskReport");
const {
  getProjectOnboardingSummary,
  isValidMonth,
} = require("../utils/projectOnboardingTarget");
const { getTodayEmployeeAbsences } = require("../utils/todayEmployeeAbsences");

const loginStaffRole = async (req, res, expectedRole) => {
  try {
    const expectedRoles = Array.isArray(expectedRole)
      ? expectedRole
      : [expectedRole];
    const { email, password } = req.body || {};

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Email and password are required",
      });
    }

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
    }

    if (!expectedRoles.includes(user.role)) {
      return res.status(403).json({
        success: false,
        message: `Access denied. Only ${expectedRoles
          .map((role) => role.toUpperCase())
          .join(" or ")} can login here`,
      });
    }

    if (user.isActive === false) {
      return res.status(403).json({
        success: false,
        message: "This account is inactive",
      });
    }

    const token = jwt.sign(
      { userId: user._id, role: user.role },
      process.env.JWT_SECRET || "fallback_secret_key",
      { expiresIn: "7d" },
    );

    res.status(200).json({
      success: true,
      message: `${user.role.toUpperCase()} login successful`,
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        phone: user.phone,
        designation: user.designation,
        department: user.department,
        profilePhoto: user.profilePhoto,
        isActive: user.isActive !== false,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const loginAdmin = (req, res) => loginStaffRole(req, res, "admin");
const loginHr = (req, res) => loginStaffRole(req, res, "hr");
const loginTrainer = (req, res) => loginStaffRole(req, res, "trainer");
const loginEmployee = (req, res) => loginStaffRole(req, res, "employee");
const loginMarketingEmployee = (req, res) =>
  loginStaffRole(req, res, "marketing_employee");
const loginMeetingCoordinator = (req, res) =>
  loginStaffRole(req, res, "meeting_coordinator");
const loginLeadGenerator = (req, res) =>
  loginStaffRole(req, res, "lead_generator");
const loginEmployeePortal = (req, res) =>
  loginStaffRole(req, res, ["employee", "content_creator"]);
const loginContentCreator = (req, res) =>
  loginStaffRole(req, res, "content_creator");

const createStaffUser = async (req, res, role) => {
  try {
    const {
      name,
      email,
      password,
      phone,
      designation,
      department,
      monthlySalary,
      monthlyVideoTarget,
    } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({
        success: false,
        message: "Name, email, and password are required",
      });
    }

    const creatorSalary =
      typeof monthlySalary === "number" ||
      (typeof monthlySalary === "string" && monthlySalary.trim() !== "")
        ? Number(monthlySalary)
        : NaN;
    const creatorVideoTarget =
      typeof monthlyVideoTarget === "number" ||
      (typeof monthlyVideoTarget === "string" &&
        monthlyVideoTarget.trim() !== "")
        ? Number(monthlyVideoTarget)
        : NaN;
    if (
      role === "content_creator" &&
      (!Number.isFinite(creatorSalary) ||
        creatorSalary < 0 ||
        !Number.isInteger(creatorVideoTarget) ||
        creatorVideoTarget < 1)
    ) {
      return res.status(400).json({
        success: false,
        message:
          "A positive integer monthlyVideoTarget and non-negative monthlySalary are required when creating a content creator",
      });
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: `${role} with this email already exists`,
      });
    }

    let profilePhotoUrl = "";
    if (req.file) {
      profilePhotoUrl = await uploadToCloudinary(req.file.buffer);
    } else if (req.body.profilePhoto) {
      profilePhotoUrl = req.body.profilePhoto;
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const newUser = await User.create({
      name,
      email,
      password: hashedPassword,
      role,
      phone: phone || "",
      designation: designation || "",
      department: department || "",
      profilePhoto: profilePhotoUrl,
    });

    let creatorContract = null;
    if (role === "content_creator") {
      try {
        creatorContract = await ContentCreatorContract.create({
          creatorId: newUser._id,
          monthlyVideoTarget: creatorVideoTarget,
          monthlySalary: creatorSalary,
        });
      } catch (error) {
        await User.findByIdAndDelete(newUser._id);
        throw error;
      }
    }

    res.status(201).json({
      success: true,
      message: `${role} account created successfully`,
      data: {
        id: newUser._id,
        name: newUser.name,
        email: newUser.email,
        role: newUser.role,
        phone: newUser.phone,
        designation: newUser.designation,
        department: newUser.department,
        profilePhoto: newUser.profilePhoto,
        isActive: newUser.isActive !== false,
        ...(creatorContract
          ? {
              monthlySalary: creatorContract.monthlySalary,
              monthlyVideoTarget: creatorContract.monthlyVideoTarget,
              contract: creatorContract,
            }
          : {}),
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const createAdmin = (req, res) => createStaffUser(req, res, "admin");
const createEmployee = (req, res) => createStaffUser(req, res, "employee");
const createHr = (req, res) => createStaffUser(req, res, "hr");
const createTrainer = (req, res) => createStaffUser(req, res, "trainer");
const createMarketingEmployee = (req, res) =>
  createStaffUser(req, res, "marketing_employee");
const createMeetingCoordinator = (req, res) =>
  createStaffUser(req, res, "meeting_coordinator");
const createLeadGenerator = (req, res) =>
  createStaffUser(req, res, "lead_generator");
const createContentCreator = (req, res) =>
  createStaffUser(req, res, "content_creator");

const getMarketingEmployees = async (req, res) => {
  try {
    const filter = { role: "marketing_employee" };
    if (req.query.isActive !== undefined) {
      if (!["true", "false"].includes(String(req.query.isActive).toLowerCase())) {
        return res.status(400).json({
          success: false,
          message: "isActive must be true or false",
        });
      }
      filter.isActive =
        String(req.query.isActive).toLowerCase() === "true"
          ? { $ne: false }
          : false;
    }

    const marketingEmployees = await User.find(filter)
      .select("_id name email role phone designation department profilePhoto isActive")
      .sort({ name: 1 })
      .lean();

    return res.status(200).json({
      success: true,
      total: marketingEmployees.length,
      marketingEmployees,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const updateMarketingEmployeeStatus = async (req, res) => {
  try {
    const { userId } = req.params;
    const { isActive } = req.body || {};
    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json({
        success: false,
        message: "A valid marketing employee ID is required",
      });
    }
    if (typeof isActive !== "boolean") {
      return res.status(400).json({
        success: false,
        message: "isActive must be a boolean",
      });
    }

    const marketingEmployee = await User.findOneAndUpdate(
      { _id: userId, role: "marketing_employee" },
      { $set: { isActive } },
      { new: true, runValidators: true },
    )
      .select("_id name email role isActive")
      .lean();
    if (!marketingEmployee) {
      return res.status(404).json({
        success: false,
        message: "Marketing employee not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: `Marketing employee ${isActive ? "activated" : "deactivated"} successfully`,
      data: marketingEmployee,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const deleteMarketingEmployee = async (req, res) => {
  try {
    const { userId } = req.params;
    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json({
        success: false,
        message: "A valid marketing employee ID is required",
      });
    }

    const marketingEmployee = await User.findOneAndUpdate(
      {
        _id: userId,
        role: "marketing_employee",
        isActive: { $ne: false },
      },
      { $set: { isActive: false } },
      { new: true },
    )
      .select("_id name email role isActive")
      .lean();

    if (!marketingEmployee) {
      return res.status(404).json({
        success: false,
        message: "Active marketing employee not found",
      });
    }

    return res.status(200).json({
      success: true,
      message:
        "Marketing employee deactivated; attendance, targets, and submission history were retained",
      data: marketingEmployee,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getContentCreators = async (req, res) => {
  try {
    const filter = { role: "content_creator" };
    if (req.query.isActive !== undefined) {
      if (!["true", "false"].includes(String(req.query.isActive).toLowerCase())) {
        return res.status(400).json({
          success: false,
          message: "isActive must be true or false",
        });
      }
      filter.isActive =
        String(req.query.isActive).toLowerCase() === "true"
          ? { $ne: false }
          : false;
    }

    const creators = await User.find(filter)
      .select("-password")
      .sort({ createdAt: -1 })
      .lean();
    const creatorIds = creators.map((creator) => creator._id);
    const contracts = await ContentCreatorContract.find({
      creatorId: { $in: creatorIds },
    })
      .select("creatorId trainerId monthlyVideoTarget monthlySalary")
      .lean();
    const contractByCreator = new Map(
      contracts.map((contract) => [contract.creatorId.toString(), contract]),
    );

    return res.status(200).json({
      success: true,
      total: creators.length,
      creators: creators.map((creator) => ({
        ...creator,
        isActive: creator.isActive !== false,
        contract: contractByCreator.get(creator._id.toString()) || null,
        monthlySalary:
          contractByCreator.get(creator._id.toString())?.monthlySalary ?? null,
      })),
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getContentCreator = async (req, res) => {
  try {
    const { userId } = req.params;
    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json({
        success: false,
        message: "A valid content creator ID is required",
      });
    }

    const [creator, contract] = await Promise.all([
      User.findOne({
        _id: userId,
        role: "content_creator",
      })
        .select("-password")
        .lean(),
      ContentCreatorContract.findOne({ creatorId: userId })
        .select("creatorId trainerId monthlyVideoTarget monthlySalary")
        .lean(),
    ]);
    if (!creator) {
      return res.status(404).json({
        success: false,
        message: "Content creator not found",
      });
    }

    return res.status(200).json({
      success: true,
      creator: {
        ...creator,
        isActive: creator.isActive !== false,
        contract,
        monthlySalary: contract?.monthlySalary ?? null,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const updateContentCreatorContract = async (req, res) => {
  try {
    const { userId } = req.params;
    const { monthlyVideoTarget, monthlySalary } = req.body || {};
    const target =
      typeof monthlyVideoTarget === "number" ||
      (typeof monthlyVideoTarget === "string" &&
        monthlyVideoTarget.trim() !== "")
        ? Number(monthlyVideoTarget)
        : NaN;
    const salary =
      typeof monthlySalary === "number" ||
      (typeof monthlySalary === "string" && monthlySalary.trim() !== "")
        ? Number(monthlySalary)
        : NaN;

    if (
      !mongoose.isValidObjectId(userId) ||
      !Number.isInteger(target) ||
      target < 1 ||
      !Number.isFinite(salary) ||
      salary < 0
    ) {
      return res.status(400).json({
        success: false,
        message:
          "A valid userId, positive integer monthlyVideoTarget, and non-negative monthlySalary are required",
      });
    }

    const creator = await User.findOne({
      _id: userId,
      role: "content_creator",
    }).select("_id");
    if (!creator) {
      return res.status(404).json({
        success: false,
        message: "Content creator not found",
      });
    }

    const contract = await ContentCreatorContract.findOneAndUpdate(
      { creatorId: userId },
      {
        $set: {
          monthlyVideoTarget: target,
          monthlySalary: salary,
        },
        $setOnInsert: { creatorId: userId },
      },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
    ).populate("trainerId", "name email");

    return res.status(200).json({
      success: true,
      message: "Content creator contract updated successfully",
      contract,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const changeContentCreatorPassword = async (req, res) => {
  try {
    const { userId } = req.params;
    const { newPassword } = req.body || {};
    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json({
        success: false,
        message: "A valid content creator ID is required",
      });
    }
    if (typeof newPassword !== "string" || newPassword.length < 8) {
      return res.status(400).json({
        success: false,
        message: "newPassword must be at least 8 characters",
      });
    }

    const creator = await User.findOne({
      _id: userId,
      role: "content_creator",
    });
    if (!creator) {
      return res.status(404).json({
        success: false,
        message: "Content creator not found",
      });
    }

    creator.password = await bcrypt.hash(newPassword, 10);
    await creator.save();

    return res.status(200).json({
      success: true,
      message: "Content creator password updated successfully",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const updateContentCreatorStatus = async (req, res) => {
  try {
    const { userId } = req.params;
    const { isActive } = req.body || {};
    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json({
        success: false,
        message: "A valid content creator ID is required",
      });
    }
    if (typeof isActive !== "boolean") {
      return res.status(400).json({
        success: false,
        message: "isActive must be a boolean",
      });
    }

    const creator = await User.findOneAndUpdate(
      { _id: userId, role: "content_creator" },
      { $set: { isActive } },
      { new: true, runValidators: true },
    ).select("-password");

    if (!creator) {
      return res.status(404).json({
        success: false,
        message: "Content creator not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: `Content creator account ${isActive ? "activated" : "deactivated"} successfully`,
      creator,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const deleteContentCreator = async (req, res) => {
  try {
    const { userId } = req.params;
    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json({
        success: false,
        message: "A valid content creator ID is required",
      });
    }

    const creator = await User.findOne({
      _id: userId,
      role: "content_creator",
    });
    if (!creator) {
      return res.status(404).json({
        success: false,
        message: "Content creator not found",
      });
    }

    await ContentCreatorVideo.deleteMany({ creatorId: userId });
    await ContentCreatorTask.deleteMany({ creatorId: userId });
    await ContentCreatorContract.deleteOne({ creatorId: userId });
    await creator.deleteOne();

    return res.status(200).json({
      success: true,
      message: "Content creator and all related data deleted successfully",
      data: { id: userId },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getAllUsers = async (req, res) => {
  try {
    const { role } = req.query;
    const filter = { _id: { $ne: req.user.userId } };

    if (role) {
      filter.role = role.toLowerCase();
    }

    const users = await User.find(filter).select("-password");

    res.status(200).json({
      success: true,
      total: users.length,
      users,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getAdminDashboard = async (req, res) => {
  try {
    const admin = await User.findById(req.user.userId).select("-password");

    const [
      totalHrs,
      totalTrainers,
      totalEmployees,
      totalMarketingEmployees,
      totalTrainerProjects,
      totalClientProjects,
      completedClientProjects,
      projectOnboarding,
      attendanceOverview,
    ] =
      await Promise.all([
        User.countDocuments({ role: "hr" }),
        User.countDocuments({ role: "trainer" }),
        User.countDocuments({ role: "employee" }),
        User.countDocuments({ role: "marketing_employee" }),
        Project.countDocuments(),
        ClientProject.countDocuments(),
        ClientProject.countDocuments({ completionPercentage: { $gte: 100 } }),
        getProjectOnboardingSummary(),
        getTodayEmployeeAbsences(),
      ]);

    const departmentsConfig = [
      { name: "Software Engineering", efficiency: 85 },
      { name: "UI / UX Design", efficiency: 92 },
      { name: "Quality Assurance", efficiency: 74 },
      { name: "DevOps & Cloud", efficiency: 68 },
    ];

    const departmentOverview = await Promise.all(
      departmentsConfig.map(async (dept) => {
        const staffCount = await User.countDocuments({
          department: new RegExp(dept.name, "i"),
        });

        return {
          name: dept.name,
          staffCount: staffCount,
          displayText: `${dept.name} (${staffCount} staff)`,
          efficiency: `${dept.efficiency}%`,
          efficiencyNumber: dept.efficiency,
        };
      }),
    );

    const isDbConnected = mongoose.connection.readyState === 1;
    const totalUsers =
      totalHrs + totalTrainers + totalEmployees + totalMarketingEmployees;

    const systemActivity = {
      serverStatus: "Online",
      database: isDbConnected ? "Connected" : "Disconnected",
      activeSessions: `${totalUsers} Users`,
    };

    res.status(200).json({
      success: true,
      message: "Admin dashboard data fetched successfully",
      data: {
        adminProfile: admin,
        stats: {
          totalHrs,
          totalTrainers,
          totalEmployees,
          totalMarketingEmployees,
          totalProjects: totalClientProjects,
          totalClientProjects,
          completedClientProjects,
          totalTrainerProjects,
        },
        projectOnboarding,
        attendanceOverview,
        departmentOverview,
        systemActivity,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

// Project tasks uploaded by all employees today (India time).
const getAdminTodayProjectTasks = async (req, res) => {
  try {
    const start = new Date(`${getIndiaDate()}T00:00:00+05:30`);
    const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
    const today = { $gte: start, $lt: end };
    // Trainer tasks that are still open, or were given or changed today.
    const trainerIds = await User.distinct("_id", { role: "trainer" });
    const assignedTasks = await Task.find({
      assignedBy: { $in: trainerIds },
      employeeId: { $ne: null },
      $or: [
        { status: { $nin: ["Completed", "Rejected"] } },
        { createdAt: today },
        { updatedAt: today },
      ],
    })
      .select(
        "employeeId clientProjectId projectName title description status priority dueDate assignedBy createdAt",
      )
      .populate("employeeId", "name designation department")
      .populate("clientProjectId", "clientName projectName")
      .populate("assignedBy", "name")
      .sort({ createdAt: -1 })
      .lean();

    const tasks = await EmployeeProjectTask.find({
      createdAt: today,
    })
      .select(
        "employeeId clientProjectId title description screenshotUrl createdAt",
      )
      .populate("employeeId", "name designation department")
      .populate("clientProjectId", "clientName projectName")
      .sort({ createdAt: -1 })
      .lean();

    return res
      .status(200)
      .json({ success: true, data: tasks, assignedTasks });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

// Every client project with its assigned employees. A project is complete once
// its progress is marked 100%.
const getAdminProjectStatus = async (req, res) => {
  try {
    const [projects, assignments] = await Promise.all([
      ClientProject.find().sort({ createdAt: -1 }).lean(),
      ClientProjectAssignment.find()
        .populate("employeeId", "name email phone designation department")
        .lean(),
    ]);

    const employeesByProject = new Map();
    assignments.forEach(({ clientProjectId, employeeId }) => {
      if (!employeeId) return; // the employee account was deleted
      const key = String(clientProjectId);
      if (!employeesByProject.has(key)) employeesByProject.set(key, []);
      employeesByProject.get(key).push(employeeId);
    });

    return res.status(200).json({
      success: true,
      data: projects.map((project) => ({
        ...project,
        completionPercentage: project.completionPercentage || 0,
        employees: employeesByProject.get(String(project._id)) || [],
      })),
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const setAdminProjectOnboardingTarget = async (req, res) => {
  try {
    const { month } = req.params;
    const { categoryTargets } = req.body || {};
    if (!isValidMonth(month)) {
      return res.status(400).json({
        success: false,
        message: "month must be in YYYY-MM format",
      });
    }
    const entries =
      categoryTargets && typeof categoryTargets === "object"
        ? Object.entries(categoryTargets)
        : [];
    const invalidEntry = entries.find(
      ([key, value]) =>
        !PROJECT_CATEGORY_KEYS.includes(key) ||
        !Number.isInteger(value) ||
        value < 0,
    );
    const targetProjects = invalidEntry
      ? 0
      : entries.reduce((sum, [, value]) => sum + value, 0);
    if (invalidEntry || targetProjects < 1) {
      return res.status(400).json({
        success: false,
        message:
          "categoryTargets must contain whole numbers (0 or more) for known categories, with at least one above 0",
      });
    }

    const existingTarget = await ProjectOnboardingTarget.exists({ month });
    const target = await ProjectOnboardingTarget.findOneAndUpdate(
      { month },
      {
        $set: {
          targetProjects,
          categoryTargets,
          updatedBy: req.user.userId,
        },
        $setOnInsert: {
          createdBy: req.user.userId,
        },
      },
      { new: true, upsert: true, runValidators: true },
    );

    return res.status(200).json({
      success: true,
      message: existingTarget
        ? "Monthly project target updated"
        : "Monthly project target created",
      data: target,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getAdminProjectOnboardingSummary = async (req, res) => {
  try {
    const { month, date } = req.query;
    if (month !== undefined && !isValidMonth(month)) {
      return res.status(400).json({
        success: false,
        message: "month must be in YYYY-MM format",
      });
    }
    if (date !== undefined && !isValidDateOnly(date)) {
      return res.status(400).json({
        success: false,
        message: "date must be a valid YYYY-MM-DD date",
      });
    }
    if (month && date && date.slice(0, 7) !== month) {
      return res.status(400).json({
        success: false,
        message: "date must belong to the selected month",
      });
    }

    const data = await getProjectOnboardingSummary({ month, date });
    return res.status(200).json({ success: true, data });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getAdminProjectProductivityEmployees = async (req, res) => {
  try {
    const employees = await User.find({ role: "employee" })
      .select("_id name email designation department profilePhoto isActive")
      .sort({ name: 1 })
      .lean();

    return res.status(200).json({
      success: true,
      total: employees.length,
      employees,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getAdminEmployeeProjectProductivity = async (req, res) => {
  try {
    const { employeeId } = req.params;
    if (!mongoose.isValidObjectId(employeeId)) {
      return res.status(400).json({
        success: false,
        message: "A valid employeeId is required",
      });
    }

    const employee = await User.findOne({
      _id: employeeId,
      role: "employee",
    }).select("_id name email designation department profilePhoto isActive");
    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found",
      });
    }

    const [productivity] = await getProjectUploadProductivity({
      employeeId: employee._id,
    });
    if (!productivity) {
      return res.status(404).json({
        success: false,
        message: "No productivity data found for this employee",
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        ...productivity,
        employee,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getAdminEmployeeDailyProjectTasks = async (req, res) => {
  try {
    const { employeeId } = req.query;
    const date = req.query.date === undefined ? getIndiaDate() : req.query.date;
    if (!mongoose.isValidObjectId(employeeId)) {
      return res.status(400).json({
        success: false,
        message: "A valid employeeId is required",
      });
    }
    if (!isValidDateOnly(date)) {
      return res.status(400).json({
        success: false,
        message: "date must be a valid YYYY-MM-DD date",
      });
    }

    const employee = await User.findOne({
      _id: employeeId,
      role: "employee",
    }).select("_id name email designation department profilePhoto isActive");
    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found",
      });
    }

    const report = await getClientProjectDailyTaskReport({
      employeeId: employee._id,
      date,
    });

    return res.status(200).json({
      success: true,
      ...report,
      employee,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getAllTrainers = async (req, res) => {
  try {
    const trainers = await User.find({ role: "trainer" }).select(
      "_id name email designation department profilePhoto",
    );

    res.status(200).json({
      success: true,
      total: trainers.length,
      trainers,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const assignProjectToTrainer = async (req, res) => {
  try {
    const { projectName, trainerId, deadline, description } = req.body;

    if (!projectName || !trainerId || !deadline || !description) {
      return res.status(400).json({
        success: false,
        message:
          "Project name, trainer, deadline, and description are required",
      });
    }

    const trainer = await User.findOne({ _id: trainerId, role: "trainer" });
    if (!trainer) {
      return res.status(404).json({
        success: false,
        message: "Selected trainer not found",
      });
    }

    let attachmentUrl = "";
    if (req.file) {
      attachmentUrl = await uploadToCloudinary(req.file.buffer);
    } else if (req.body.attachment) {
      attachmentUrl = req.body.attachment;
    }

    const newProject = await Project.create({
      projectName,
      trainerId,
      deadline,
      description,
      attachment: attachmentUrl,
      assignedBy: req.user.userId,
    });

    const populatedProject = await Project.findById(newProject._id)
      .populate("trainerId", "name email designation profilePhoto")
      .populate("assignedBy", "name email");

    res.status(201).json({
      success: true,
      message: "Project assigned to trainer successfully",
      project: populatedProject,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getAllProjects = async (req, res) => {
  try {
    const projects = await Project.find()
      .populate("trainerId", "name email designation profilePhoto")
      .populate("assignedBy", "name email")
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      total: projects.length,
      projects,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getStaffAttendanceReview = async (req, res) => {
  try {
    const { userId } = req.params;

    const now = new Date();
    const currentMonth = now.toLocaleDateString("en-IN", {
      timeZone: "Asia/Kolkata",
      month: "long",
    });
    const currentYear = parseInt(
      now.toLocaleDateString("en-IN", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
      }),
      10,
    );

    const targetMonth = req.query.month || currentMonth;
    const targetYear = parseInt(req.query.year || currentYear, 10);

    const staff = await User.findById(userId).select("-password");
    if (!staff) {
      return res.status(404).json({
        success: false,
        message: "Staff member not found",
      });
    }

    const salaryRecord = await Salary.findOne({ userId });
    const currentSalary = salaryRecord ? salaryRecord.amount : 0;

    const daysPresent = await Attendance.countDocuments({
      userId,
      month: targetMonth,
      year: targetYear,
    });

    const totalWorkingDays = 26;
    const approvedLeaves = Math.max(0, totalWorkingDays - daysPresent);
    const attendanceRatio = Math.round((daysPresent / totalWorkingDays) * 100);

    res.status(200).json({
      success: true,
      message: "Staff attendance summary fetched successfully",
      data: {
        staff: {
          id: staff._id,
          name: staff.name,
          email: staff.email,
          role: staff.role,
          department: staff.department,
          designation: staff.designation,
          currentSalary: currentSalary,
          currentSalaryFormatted: `₹${currentSalary.toLocaleString("en-IN")}`,
          profilePhoto: staff.profilePhoto,
        },
        monthlyAttendanceSummary: {
          month: targetMonth,
          year: targetYear,
          daysPresentText: `${daysPresent} / ${totalWorkingDays} Days`,
          daysPresentCount: daysPresent,
          totalWorkingDays: totalWorkingDays,
          approvedLeavesText: `${approvedLeaves} Days`,
          approvedLeavesCount: approvedLeaves,
          attendanceRatio: `${attendanceRatio}%`,
          attendanceRatioNumber: attendanceRatio,
        },
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const adjustStaffSalary = async (req, res) => {
  try {
    const { userId } = req.params;
    const { salary } = req.body;

    if (salary === undefined || salary === null || isNaN(salary)) {
      return res.status(400).json({
        success: false,
        message: "Valid salary amount is required",
      });
    }

    const staff = await User.findById(userId).select("-password");
    if (!staff) {
      return res.status(404).json({
        success: false,
        message: "Staff member not found",
      });
    }

    const updatedSalaryRecord = await Salary.findOneAndUpdate(
      { userId },
      {
        amount: Number(salary),
        updatedBy: req.user.userId,
      },
      { new: true, upsert: true },
    );

    res.status(200).json({
      success: true,
      message: `Salary for ${staff.name} updated to ₹${Number(salary).toLocaleString("en-IN")} successfully`,
      data: {
        userId: staff._id,
        name: staff.name,
        email: staff.email,
        updatedSalary: updatedSalaryRecord.amount,
        updatedSalaryFormatted: `₹${updatedSalaryRecord.amount.toLocaleString("en-IN")}`,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getAllEmployeeTasks = async (req, res) => {
  try {
    const tasks = await Task.find()
      .populate("employeeId", "name email department designation profilePhoto")
      .populate("assignedBy", "name email role")
      .populate("trainerId", "name email role")
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      total: tasks.length,
      tasks,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getWorkTaskUsers = async (req, res) => {
  try {
    const users = await User.find({
      role: { $in: ["employee", "content_creator"] },
    })
      .select("_id name email role designation department profilePhoto isActive")
      .sort({ name: 1 });

    return res.status(200).json({
      success: true,
      total: users.length,
      users,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getAllWorkTasks = async (req, res) => {
  try {
    const { userId, role } = req.query;
    const supportedRoles = ["employee", "content_creator"];

    if (role !== undefined && !supportedRoles.includes(role)) {
      return res.status(400).json({
        success: false,
        message: "role must be employee or content_creator",
      });
    }
    if (userId !== undefined && !mongoose.isValidObjectId(userId)) {
      return res.status(400).json({
        success: false,
        message: "userId must be a valid ID",
      });
    }

    let selectedUser = null;
    if (userId !== undefined) {
      selectedUser = await User.findOne({
        _id: userId,
        ...(role ? { role } : { role: { $in: supportedRoles } }),
      }).select("_id name email role designation department profilePhoto isActive");
      if (!selectedUser) {
        return res.status(404).json({
          success: false,
          message: "Employee or content creator not found",
        });
      }
    }

    const includeEmployeeTasks = !role || role === "employee";
    const includeCreatorTasks = !role || role === "content_creator";
    const [employeeTasks, creatorTasks] = await Promise.all([
      includeEmployeeTasks
        ? Task.find(userId ? { employeeId: userId } : {})
            .populate(
              "employeeId",
              "name email department designation profilePhoto",
            )
            .populate("assignedBy", "name email role")
            .populate("trainerId", "name email role")
            .populate("activeClientId", "clientName projectName")
            .populate("submissions.employeeId", "name email")
            .populate("submissions.reviewedBy", "name email role")
            .sort({ createdAt: -1 })
            .lean()
        : [],
      includeCreatorTasks
        ? ContentCreatorTask.find(userId ? { creatorId: userId } : {})
            .populate("creatorId", "name email profilePhoto")
            .populate("trainerId", "name email")
            .sort({ createdAt: -1 })
            .lean()
        : [],
    ]);

    const creatorTaskIds = creatorTasks.map((task) => task._id);
    const creatorVideos = creatorTaskIds.length
      ? await ContentCreatorVideo.find({ taskId: { $in: creatorTaskIds } })
          .populate("reviewedBy", "name email role")
          .sort({ submittedAt: -1 })
          .lean()
      : [];
    const videosByTask = new Map();
    for (const video of creatorVideos) {
      const taskId = video.taskId.toString();
      const taskVideos = videosByTask.get(taskId) || [];
      taskVideos.push(video);
      videosByTask.set(taskId, taskVideos);
    }

    const creatorTasksWithVideos = creatorTasks.map((task) => ({
      ...task,
      videos: videosByTask.get(task._id.toString()) || [],
    }));

    return res.status(200).json({
      success: true,
      selectedUser,
      totals: {
        employeeTasks: employeeTasks.length,
        creatorTasks: creatorTasksWithVideos.length,
        creatorVideoSubmissions: creatorVideos.length,
      },
      employeeTasks,
      creatorTasks: creatorTasksWithVideos,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const deleteAllWorkTasks = async (req, res) => {
  try {
    if ((req.body || {}).confirm !== "DELETE_ALL_WORK_TASKS") {
      return res.status(400).json({
        success: false,
        message:
          'Send confirm: "DELETE_ALL_WORK_TASKS" to permanently delete all work-task data',
      });
    }

    const creatorTaskIds = await ContentCreatorTask.distinct("_id");
    const deletedCreatorVideos = creatorTaskIds.length
      ? await ContentCreatorVideo.deleteMany({
          taskId: { $in: creatorTaskIds },
        })
      : { deletedCount: 0 };
    const deletedCreatorTasks = await ContentCreatorTask.deleteMany({});
    const deletedEmployeeTasks = await Task.deleteMany({});

    return res.status(200).json({
      success: true,
      message: "All work-task data deleted successfully",
      deleted: {
        employeeTasks: deletedEmployeeTasks.deletedCount,
        creatorTasks: deletedCreatorTasks.deletedCount,
        creatorVideoSubmissions: deletedCreatorVideos.deletedCount,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const deleteWorkTask = async (req, res) => {
  try {
    const { taskType, taskId } = req.params;
    if (!["employee", "creator"].includes(taskType)) {
      return res.status(400).json({
        success: false,
        message: "taskType must be employee or creator",
      });
    }
    if (!mongoose.isValidObjectId(taskId)) {
      return res.status(400).json({
        success: false,
        message: "taskId must be a valid ID",
      });
    }

    if (taskType === "employee") {
      const task = await Task.findById(taskId);
      if (!task) {
        return res.status(404).json({
          success: false,
          message: "Employee task not found",
        });
      }

      const deletedEmployeeSubmissions = task.submissions.length;
      await task.deleteOne();
      return res.status(200).json({
        success: true,
        message: "Employee task deleted",
        deletedEmployeeSubmissions,
      });
    }

    const task = await ContentCreatorTask.findById(taskId);
    if (!task) {
      return res.status(404).json({
        success: false,
        message: "Content creator task not found",
      });
    }

    const submissionDeleteResult = await ContentCreatorVideo.deleteMany({
      taskId: task._id,
    });
    await task.deleteOne();
    return res.status(200).json({
      success: true,
      message: "Content creator task deleted",
      deletedVideoSubmissions: submissionDeleteResult.deletedCount,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const updateTaskStatus = async (req, res) => {
  try {
    const { taskId } = req.params;
    let { status } = req.body;

    const allowedStatuses = [
      "Pending",
      "In Progress",
      "Under Review",
      "Completed",
      "Rejected",
    ];

    const formattedStatus =
      status.charAt(0).toUpperCase() + status.slice(1).toLowerCase();

    const finalStatus =
      status.toLowerCase() === "in progress" ? "In Progress" : formattedStatus;

    if (!allowedStatuses.includes(finalStatus)) {
      return res.status(400).json({
        success: false,
        message: `Invalid status. Must be one of: ${allowedStatuses.join(", ")}`,
      });
    }

    const task = await Task.findByIdAndUpdate(
      taskId,
      { status: finalStatus },
      { new: true },
    ).populate("employeeId", "name email");

    if (!task) {
      return res.status(404).json({
        success: false,
        message: "Task not found",
      });
    }

    res.status(200).json({
      success: true,
      message: `Task status updated to ${finalStatus} successfully`,
      task,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const deleteEmployee = async (req, res) => {
  try {
    const { userId } = req.params;

    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json({
        success: false,
        message: "A valid employee ID is required",
      });
    }

    const user = await User.findOne({ _id: userId, role: "employee" });
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "Employee not found",
      });
    }

    await user.deleteOne();

    return res.status(200).json({
      success: true,
      message: "Employee deleted permanently",
      data: {
        id: user._id,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const changeEmployeePassword = async (req, res) => {
  try {
    const { userId } = req.params;
    const { newPassword } = req.body;

    if (!newPassword) {
      return res.status(400).json({
        success: false,
        message: "New password is required",
      });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    user.password = hashedPassword;
    await user.save();

    res.status(200).json({
      success: true,
      message: "Password changed successfully",
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

module.exports = {
  loginAdmin,
  loginHr,
  loginTrainer,
  loginEmployee,
  loginMarketingEmployee,
  loginMeetingCoordinator,
  loginLeadGenerator,
  loginEmployeePortal,
  loginContentCreator,
  createAdmin,
  createEmployee,
  createHr,
  createTrainer,
  createMarketingEmployee,
  createMeetingCoordinator,
  createLeadGenerator,
  getMarketingEmployees,
  updateMarketingEmployeeStatus,
  deleteMarketingEmployee,
  createContentCreator,
  getContentCreators,
  getContentCreator,
  updateContentCreatorContract,
  changeContentCreatorPassword,
  updateContentCreatorStatus,
  deleteContentCreator,
  getAllUsers,
  getAdminDashboard,
  setAdminProjectOnboardingTarget,
  getAdminProjectOnboardingSummary,
  getAdminProjectStatus,
  getAdminTodayProjectTasks,
  getAdminProjectProductivityEmployees,
  getAdminEmployeeProjectProductivity,
  getAdminEmployeeDailyProjectTasks,
  getAllTrainers,
  assignProjectToTrainer,
  getAllProjects,
  getStaffAttendanceReview,
  adjustStaffSalary,
  getAllEmployeeTasks,
  getWorkTaskUsers,
  getAllWorkTasks,
  deleteAllWorkTasks,
  deleteWorkTask,
  updateTaskStatus,
  deleteEmployee,
  changeEmployeePassword,
};
