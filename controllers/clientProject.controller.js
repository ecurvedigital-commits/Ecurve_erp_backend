const ClientProject = require("../models/clientProject.model");
const ActiveClient = require("../models/activeClient.model");
const ClientProjectAssignment = require("../models/clientProjectAssignment.model");
const EmployeeProjectTask = require("../models/employeeProjectTask.model");
const mongoose = require("mongoose");
const { PROJECT_CATEGORY_KEYS } = require("../utils/projectCategories");

const saveClientProject = async (req, res) => {
  try {
    const { clientName, projectName, category, description } = req.body || {};
    const normalizedClientName =
      typeof clientName === "string" ? clientName.trim() : "";
    const normalizedProjectName =
      typeof projectName === "string" ? projectName.trim() : "";

    if (!normalizedClientName || !normalizedProjectName) {
      return res.status(400).json({
        success: false,
        message: "Non-empty clientName and projectName are required",
      });
    }

    if (!PROJECT_CATEGORY_KEYS.includes(category)) {
      return res.status(400).json({
        success: false,
        message: `category must be one of: ${PROJECT_CATEGORY_KEYS.join(", ")}`,
      });
    }

    const newEntry = await ClientProject.create({
      clientName: normalizedClientName,
      projectName: normalizedProjectName,
      category,
      description: typeof description === "string" ? description.trim() : "",
    });

    return res.status(201).json({
      success: true,
      message: "Client and project saved successfully",
      data: newEntry,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getClientProjectDropdown = async (req, res) => {
  try {
    const list = await ClientProject.find(
      {
        $or: [
          { completionPercentage: { $lt: 100 } },
          { completionPercentage: { $exists: false } },
        ],
      },
      "clientName projectName category description completionPercentage",
    );

    return res.status(200).json({
      success: true,
      data: list,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getClientProjectById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "A valid client project ID is required",
      });
    }

    const clientProject = await ClientProject.findById(id);
    if (!clientProject) {
      return res.status(404).json({
        success: false,
        message: "Client project not found",
      });
    }

    return res.status(200).json({
      success: true,
      data: clientProject,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const updateClientProject = async (req, res) => {
  try {
    const { id } = req.params;
    const { clientName, projectName, category, description } = req.body || {};
    const updates = {};

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "A valid client project ID is required",
      });
    }

    if (clientName !== undefined) {
      if (typeof clientName !== "string" || !clientName.trim()) {
        return res.status(400).json({
          success: false,
          message: "clientName must be a non-empty string",
        });
      }
      updates.clientName = clientName.trim();
    }

    if (projectName !== undefined) {
      if (typeof projectName !== "string" || !projectName.trim()) {
        return res.status(400).json({
          success: false,
          message: "projectName must be a non-empty string",
        });
      }
      updates.projectName = projectName.trim();
    }

    if (category !== undefined) {
      if (!PROJECT_CATEGORY_KEYS.includes(category)) {
        return res.status(400).json({
          success: false,
          message: `category must be one of: ${PROJECT_CATEGORY_KEYS.join(", ")}`,
        });
      }
      updates.category = category;
    }

    if (description !== undefined) {
      if (typeof description !== "string") {
        return res.status(400).json({
          success: false,
          message: "description must be a string",
        });
      }
      updates.description = description.trim();
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        success: false,
        message: "At least one of clientName, projectName, category or description is required",
      });
    }

    const clientProject = await ClientProject.findByIdAndUpdate(
      id,
      { $set: updates },
      { new: true, runValidators: true },
    );
    if (!clientProject) {
      return res.status(404).json({
        success: false,
        message: "Client project not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Client project updated successfully",
      data: clientProject,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const updateClientProjectProgress = async (req, res) => {
  try {
    const { id } = req.params;
    const { completionPercentage } = req.body || {};
    const progress =
      typeof completionPercentage === "number" ||
      (typeof completionPercentage === "string" &&
        completionPercentage.trim() !== "")
        ? Number(completionPercentage)
        : NaN;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "A valid client project ID is required",
      });
    }

    if (!Number.isFinite(progress) || progress < 0 || progress > 100) {
      return res.status(400).json({
        success: false,
        message: "completionPercentage must be a number from 0 to 100",
      });
    }

    const clientProject = await ClientProject.findById(id);
    if (!clientProject) {
      return res.status(404).json({
        success: false,
        message: "Client project not found",
      });
    }

    const wasCompleted = clientProject.completionPercentage === 100;
    clientProject.completionPercentage = progress;
    if (progress === 100) {
      if (!wasCompleted || !clientProject.completedAt) {
        clientProject.completedAt = new Date();
      }
    } else {
      clientProject.completedAt = null;
    }
    await clientProject.save();

    return res.status(200).json({
      success: true,
      message:
        progress === 100
          ? "Client project marked as complete"
          : "Client project progress updated successfully",
      data: clientProject,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const deleteClientProject = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "A valid client project ID is required",
      });
    }

    const clientProject = await ClientProject.findById(id);
    if (!clientProject) {
      return res.status(404).json({
        success: false,
        message: "Client project not found",
      });
    }

    await ActiveClient.updateMany(
      { clientProjectId: clientProject._id },
      { $set: { clientProjectId: null } },
    );
    await ClientProjectAssignment.deleteMany({
      clientProjectId: clientProject._id,
    });
    await EmployeeProjectTask.deleteMany({
      clientProjectId: clientProject._id,
    });
    await clientProject.deleteOne();

    return res.status(200).json({
      success: true,
      message: "Client project deleted successfully",
      data: { id: clientProject._id },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

module.exports = {
  saveClientProject,
  getClientProjectDropdown,
  getClientProjectById,
  updateClientProject,
  updateClientProjectProgress,
  deleteClientProject,
};