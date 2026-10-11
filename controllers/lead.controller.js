const Lead = require("../models/lead.model");

const createLead = async (req, res) => {
  try {
    const { clientName, contactPerson, email, phone, followUpDate, notes } =
      req.body;

    if (!clientName || !followUpDate) {
      return res.status(400).json({
        success: false,
        message: "Client name and follow-up date are required",
      });
    }

    const newLead = await Lead.create({
      clientName,
      contactPerson: contactPerson || "",
      email: email || "",
      phone: phone || "",
      followUpDate,
      notes: notes || "",
      createdBy: req.user.userId,
    });

    res.status(201).json({
      success: true,
      message: "Lead created successfully",
      data: newLead,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getAllLeads = async (req, res) => {
  try {
    const leads = await Lead.find().sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      total: leads.length,
      data: leads,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const deleteLead = async (req, res) => {
  try {
    const { leadId } = req.params;

    const lead = await Lead.findById(leadId);
    if (!lead) {
      return res.status(404).json({
        success: false,
        message: "Lead not found",
      });
    }

    await Lead.findByIdAndDelete(leadId);

    res.status(200).json({
      success: true,
      message: "Lead deleted successfully",
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

module.exports = {
  createLead,
  getAllLeads,
  deleteLead,
};
