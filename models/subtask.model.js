const mongoose = require("mongoose");

const ref = (name) => ({
  type: mongoose.Schema.Types.ObjectId,
  ref: name,
  required: true,
});

// A piece of work a trainer gives anyone on the team. The project is optional;
// employeeId is whoever has to do it, whatever their role.
const subtaskSchema = new mongoose.Schema(
  {
    clientProjectId: { ...ref("ClientProject"), required: false, default: null },
    employeeId: ref("User"),
    trainerId: ref("User"),
    title: { type: String, required: true, trim: true },
    details: { type: String, trim: true, default: "" },
    assignedDate: { type: String, required: true, index: true },
    // Moves one day ahead if the employee marks it ongoing, once only.
    dueDate: { type: String, required: true },
    carriedForward: { type: Boolean, default: false },
    status: { type: String, enum: ["open", "completed"], default: "open" },
    completedAt: { type: Date, default: null },
    note: { type: String, trim: true, default: "" },
    screenshotUrls: { type: [String], default: [] },
    link: { type: String, trim: true, default: "" },
  },
  { timestamps: true },
);

subtaskSchema.index({ employeeId: 1, status: 1, dueDate: 1 });

module.exports = mongoose.model("Subtask", subtaskSchema);
