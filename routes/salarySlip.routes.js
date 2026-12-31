const express = require("express");
const controller = require("../controllers/salarySlip.controller");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");

const router = express.Router();
router.use(authMiddleware);

const sender = authorizeRoles("admin", "trainer");

router.post("/send", sender, controller.sendSlips);
router.get("/mine", controller.listMine);
router.get("/", sender, controller.findSent);
router.get("/month", sender, controller.listMonth);
router.get("/:slipId/pdf", controller.downloadSlip);
router.delete("/", sender, controller.deleteMonth);
router.delete("/:slipId", sender, controller.deleteSlip);

module.exports = router;
