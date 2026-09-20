const mongoose = require("mongoose");

const attendanceSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    punchInTime: {
      type: Date,
      required: true,
    },
    punchOutTime: {
      type: Date,
    },
    time: {
      type: String,
      required: true,
    },
    punchOutFormattedTime: {
      type: String,
    },
    totalHours: {
      type: String,
    },
    day: {
      type: String,
      required: true,
    },
    date: {
      type: Number,
      required: true,
    },
    month: {
      type: String,
      required: true,
    },
    year: {
      type: Number,
      required: true,
    },
    fullDateString: {
      type: String,
      required: true,
    },
    status: {
      type: String,
      enum: ["punched-in", "punched-out", "present"],
      default: "punched-in",
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model("Attendance", attendanceSchema);
