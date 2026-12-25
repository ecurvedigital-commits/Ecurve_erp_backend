const mongoose = require("mongoose");

// Single shared document holding the daily targets that every meeting
// coordinator works towards. A target of null means "no target".
const targetField = {
  type: Number,
  min: 0,
  default: null,
};

const meetingCoordinatorSettingsSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      default: "default",
      unique: true,
    },
    targets: {
      email: { ...targetField, default: 100 },
      one_to_one: { ...targetField, default: 50 },
      meeting_followup: { ...targetField, default: null },
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model(
  "MeetingCoordinatorSettings",
  meetingCoordinatorSettingsSchema,
);
