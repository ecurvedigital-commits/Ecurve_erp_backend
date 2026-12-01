const mongoose = require("mongoose");

const expenseSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    submittedByRole: {
      type: String,
      enum: ["employee", "trainer"],
      required: true,
    },
    assignedTrainerIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
    title: { type: String, required: true, trim: true },
    category: { type: String, trim: true, default: "" },
    description: { type: String, trim: true, default: "" },
    amount: { type: Number, required: true, min: 0.01 },
    expenseDate: { type: String, required: true },
    receiptUrl: { type: String, default: "" },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      required: true,
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    reviewedAt: { type: Date, default: null },
    reviewComment: { type: String, trim: true, default: "" },
  },
  { timestamps: true },
);

expenseSchema.index({ expenseDate: -1, status: 1 });
expenseSchema.index({ userId: 1, expenseDate: -1 });
expenseSchema.index({ assignedTrainerIds: 1, status: 1 });

module.exports = mongoose.model("Expense", expenseSchema);
