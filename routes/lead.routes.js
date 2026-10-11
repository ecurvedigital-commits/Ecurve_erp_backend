const express = require("express");
const {
  createLead,
  getAllLeads,
  deleteLead,
} = require("../controllers/lead.controller");
const { upload } = require("../config/cloudinary");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");

const router = express.Router();

router.use(authMiddleware);

const isAdmin = authorizeRoles("admin");

router.post("/", isAdmin, upload.none(), createLead);
router.get("/", isAdmin, getAllLeads);
router.delete("/:leadId", isAdmin, deleteLead);

module.exports = router;
