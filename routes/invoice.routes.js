const express = require("express");
const {
  createInvoice,
  getAllInvoices,
  deleteInvoice,
  sendInvoiceEmail,
} = require("../controllers/invoice.controller");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");

const router = express.Router();

router.use(authMiddleware);
const isAdmin = authorizeRoles("admin");

router.post("/", isAdmin, createInvoice);
router.get("/", isAdmin, getAllInvoices);
router.delete("/:invoiceId", isAdmin, deleteInvoice);
router.post("/:invoiceId/send-email", isAdmin, sendInvoiceEmail);

module.exports = router;
