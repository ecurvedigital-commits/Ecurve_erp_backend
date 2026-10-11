const mongoose = require("mongoose");

const invoiceItemSchema = new mongoose.Schema({
  label: { type: String, required: true },
  account: { type: String, default: "200110 Local Sales" },
  price: { type: Number, required: true },
});

const invoiceSchema = new mongoose.Schema(
  {
    invoiceNumber: { type: String, required: true, unique: true },
    customerName: { type: String, required: true },
    customerEmail: { type: String, required: true },
    customerAddress: { type: String, default: "" },
    accountNumber: { type: String, default: "" }, // <--- Naya field added
    upiId: { type: String, default: "" }, // <--- Naya field added
    invoiceDate: { type: String, required: true },
    dueDate: { type: String, required: true },
    items: [invoiceItemSchema],
    totalAmount: { type: Number, required: true },
    status: { type: String, default: "Posted" },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model("Invoice", invoiceSchema);
