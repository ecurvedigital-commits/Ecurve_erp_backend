const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/user.model");
const Project = require("../models/project.model");
const { uploadToCloudinary } = require("../config/cloudinary");

const loginAdmin = async (req, res) => {
  try {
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
        message: "Invalid credentials",
      });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: "Invalid credentials",
      });
    }

    if (user.role !== "admin") {
      return res.status(403).json({
        success: false,
        message: "Access denied. Only admins can login",
      });
    }

    const token = jwt.sign(
      { userId: user._id, role: user.role },
      process.env.JWT_SECRET || "fallback_secret_key",
      { expiresIn: "7d" },
    );

    res.status(200).json({
      success: true,
      message: "Login successful",
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const createStaffUser = async (req, res, role) => {
  try {
    const { name, email, password, phone, designation, department } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({
        success: false,
        message: "Name, email, and password are required",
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

const getAllUsers = async (req, res) => {
  try {
    const { role } = req.query;
    const filter = { _id: { $ne: req.user.userId } };

    if (role) {
      filter.role = role.toLowerCase();
    }

    const users = await User.find(filter);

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
    const counts = {
      employees: await User.countDocuments({ role: "employee" }),
      hrs: await User.countDocuments({ role: "hr" }),
      trainers: await User.countDocuments({ role: "trainer" }),
      projects: await Project.countDocuments(),
    };

    res.status(200).json({
      success: true,
      profile: admin,
      counts,
    });
  } catch (error) {
    res.status(500).json({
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

module.exports = {
  loginAdmin,
  createAdmin,
  createEmployee,
  createHr,
  createTrainer,
  getAllUsers,
  getAdminDashboard,
  getAllTrainers,
  assignProjectToTrainer,
  getAllProjects,
};
