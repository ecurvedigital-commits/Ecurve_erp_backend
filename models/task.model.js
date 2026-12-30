const mongoose = require("mongoose");

const workSubmissionSchema = new mongoose.Schema({
  employeeId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  description: {
    type: String,
    required: true,
    trim: true,
  },
  imageUrl: {
    type: String,
    default: "",
  },
  imageUrls: {
    type: [String],
    default: [],
  },
  submittedAt: {
    type: Date,
    default: Date.now,
  },
  reviewStatus: {
    type: String,
    enum: ["Pending", "Accepted", "Rejected"],
    default: "Pending",
  },
  title: {
    type: String,
    trim: true,
    default: "",
  },
  reviewedAt: {
    type: Date,
    default: null,
  },
  reviewedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    default: null,
  },
  reviewComment: {
    type: String,
    trim: true,
    default: "",
  },
});

const taskSchema = new mongoose.Schema(
  {
    projectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Project",
      default: null,
    },
    projectName: {
      type: String,
      required: true,
      trim: true,
    },
    trainerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    clientProjectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ClientProject",
      default: null,
    },
    activeClientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ActiveClient",
      default: null,
    },
    cost: {
      type: Number,
      min: 0,
      default: 0,
    },
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    frequency: {
      type: String,
      enum: ["daily", "weekly"],
      default: "daily",
    },
    category: {
      type: String,
      enum: [
        "Client Revision",
        "Bug Fix",
        "Feature Request",
        "Internal Update",
        "Other",
      ],
      default: "Other",
    },
    priority: {
      type: String,
      enum: ["Low", "Medium", "High", "Urgent"],
      default: "Medium",
    },
    dueDate: {
      type: String,
      default: null,
    },
    instructions: {
      type: String,
      trim: true,
      default: null,
    },
    description: {
      type: String,
      required: true,
      trim: true,
    },
    imageUrl: {
      type: String,
      default: null,
    },
    status: {
      type: String,
      enum: ["Pending", "In Progress", "Under Review", "Completed", "Rejected"],
      default: "Pending",
    },
    assignedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    submissions: [workSubmissionSchema],
  },
  { timestamps: true },
);

module.exports = mongoose.model("Task", taskSchema);
