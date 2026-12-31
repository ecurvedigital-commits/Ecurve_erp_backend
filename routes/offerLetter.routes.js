const express = require("express");
const controller = require("../controllers/offerLetter.controller");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");

const router = express.Router();
router.use(authMiddleware);

const sender = authorizeRoles("admin", "trainer");

router.post("/preview", sender, controller.previewOffer);
router.post("/", sender, controller.createOffer);
router.get("/mine", controller.listMine);
router.get("/", sender, controller.listOffers);
router.get("/:offerId/pdf", controller.downloadOffer);

module.exports = router;
