const ClientProject = require("../models/clientProject.model");

const saveClientProject = async (req, res) => {
  try {
    const { clientName, projectName } = req.body;

    if (!clientName || !projectName) {
      return res.status(400).json({
        success: false,
        message: "Client name and project name are required",
      });
    }

    const newEntry = await ClientProject.create({
      clientName,
      projectName,
    });

    res.status(201).json({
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

    res.status(200).json({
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

module.exports = {
  saveClientProject,
  getClientProjectDropdown,
};