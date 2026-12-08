const mongoose = require("mongoose");

const chatMessageSchema = new mongoose.Schema(
  {
    from: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    // A message goes either to one person (`to`) or to a group.
    to: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required() {
        return !this.group;
      },
    },
    group: { type: mongoose.Schema.Types.ObjectId, ref: "ChatGroup" },
    text: { type: String, required: true, trim: true, maxlength: 2000 },
    readAt: { type: Date, default: null },
  },
  { timestamps: true },
);

chatMessageSchema.index({ from: 1, to: 1, createdAt: -1 });
chatMessageSchema.index({ to: 1, readAt: 1 });
chatMessageSchema.index({ group: 1, createdAt: -1 });

module.exports = mongoose.model("ChatMessage", chatMessageSchema);
