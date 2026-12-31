const mongoose = require("mongoose");

const required = (type) => ({ type, required: true, trim: true });

const offerLetterSchema = new mongoose.Schema(
  {
    // Set when the person already has a login, so it shows on their dashboard.
    recipientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    name: required(String),
    email: { ...required(String), lowercase: true },
    address: { type: String, trim: true, default: "" },
    designation: required(String),
    department: required(String),
    employmentType: required(String),
    location: required(String),
    joiningDate: required(Date),
    acceptBy: required(Date),
    issuedAt: required(Date),
    monthlySalary: { type: Number, required: true, min: 1 },
    probationMonths: { type: Number, required: true, min: 0 },
    noticeDays: { type: Number, required: true, min: 0 },
    notes: { type: String, trim: true, default: "", maxlength: 600 },
    reference: required(String),
    sentBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    emailedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

offerLetterSchema.index({ recipientId: 1, createdAt: -1 });

module.exports = mongoose.model("OfferLetter", offerLetterSchema);
