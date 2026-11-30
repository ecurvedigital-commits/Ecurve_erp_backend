const mongoose = require("mongoose");
const attendanceSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    punchInTime: { type: Date },
    punchOutTime: { type: Date },
    punchInImage: { type: String },
    punchOutImage: { type: String },
    attendanceStatus: {
      type: String,
      enum: ["present", "absent"],
    },
    time: String,
    punchOutFormattedTime: String,
    totalHours: String,
    correctedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    correctedAt: Date,
    day: String,
    date: Number,
    month: String,
    year: Number,
    fullDateString: String,
    status: {
      type: String,
      enum: ["punched-in", "punched-out"],
      default: "punched-in",
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model("Attendance", attendanceSchema);
