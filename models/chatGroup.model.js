const mongoose = require("mongoose");

const userRef = { type: mongoose.Schema.Types.ObjectId, ref: "User" };

const chatGroupSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    members: [userRef],
    createdBy: { ...userRef, required: true },
    // When each member last read the group, used for unread counts.
    lastRead: { type: Map, of: Date, default: {} },
  },
  { timestamps: true },
);

chatGroupSchema.index({ members: 1 });

module.exports = mongoose.model("ChatGroup", chatGroupSchema);
