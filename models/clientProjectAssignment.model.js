const mongoose = require("mongoose");

const clientProjectAssignmentSchema = new mongoose.Schema(
  {
    clientProjectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ClientProject",
      required: true,
    },
    trainerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  { timestamps: true },
);

clientProjectAssignmentSchema.index(
  { clientProjectId: 1, employeeId: 1 },
  { unique: true },
);
clientProjectAssignmentSchema.index({ trainerId: 1, createdAt: -1 });
clientProjectAssignmentSchema.index({ employeeId: 1, createdAt: -1 });

module.exports = mongoose.model(
  "ClientProjectAssignment",
  clientProjectAssignmentSchema,
);
