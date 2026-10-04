const mongoose = require("mongoose");

const taskSchema = new mongoose.Schema({
  text: { type: String, required: true },
  assignee: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
});

const activeClientSchema = new mongoose.Schema(
  {
    clientName: { type: String, required: true },
    projectName: { type: String, required: true },
    description: { type: String },
    deadline: { type: String },
    tasks: [taskSchema],
    submissions: [
      {
        employeeId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        taskText: { type: String },
        comment: { type: String },
        screenshot: { type: String },
        submittedAt: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true }
);

module.exports = mongoose.model("ActiveClient", activeClientSchema);