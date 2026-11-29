const ClientProject = require("../models/clientProject.model");
const ActiveClient = require("../models/activeClient.model");
const mongoose = require("mongoose");

const saveClientProject = async (req, res) => {
  try {
    const { clientName, projectName } = req.body || {};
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

    const newEntry = await ClientProject.create({
      clientName: normalizedClientName,
      projectName: normalizedProjectName,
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
    const list = await ClientProject.find({}, "clientName projectName");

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
  deleteClientProject,
};