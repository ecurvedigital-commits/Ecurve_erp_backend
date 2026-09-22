const mongoose = require("mongoose");
const attendanceSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    punchInTime: { type: Date, required: true },
    punchOutTime: { type: Date },
    punchInImage: { type: String, required: true },
    punchOutImage: { type: String },
    time: String,
    punchOutFormattedTime: String,
    totalHours: String,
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
