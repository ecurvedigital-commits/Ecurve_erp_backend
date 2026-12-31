const mongoose = require("mongoose");
const { REMOVED_ROLES } = require("../utils/roles");

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    password: {
      type: String,
      required: true,
    },
    role: {
      type: String,
      enum: [
        "admin",
        "hr",
        "trainer",
        "employee",
        "marketing_employee",
        "meeting_coordinator",
      ],
      required: true,
    },
    phone: {
      type: String,
      trim: true,
    },
    designation: {
      type: String,
      trim: true,
    },
    department: {
      type: String,
      trim: true,
    },
    profilePhoto: {
      type: String,
      default: "",
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  },
);

// Old accounts of removed roles stay stored but drop out of every list and
// login. Lookups by id still resolve, so names on old records keep working.
userSchema.pre(/^(find|count)/, function () {
  if (this.getOptions().includeRemoved) return;
  const id = this.getFilter()._id;
  if (id && !id.$ne && !id.$nin) return;
  this.and([{ role: { $nin: REMOVED_ROLES } }]);
});

module.exports = mongoose.model("User", userSchema);
