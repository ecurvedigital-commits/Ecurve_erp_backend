const multer = require("multer");

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 10 },
  fileFilter: (req, file, done) =>
    file.mimetype.startsWith("image/")
      ? done(null, true)
      : done(new Error("Only image screenshots are allowed")),
}).array("screenshots", 10);

module.exports = (req, res, next) =>
  upload(req, res, (error) =>
    error
      ? res.status(400).json({ success: false, message: error.message })
      : next(),
  );
