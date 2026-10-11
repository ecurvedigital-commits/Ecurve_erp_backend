const Invoice = require("../models/invoice.model");
const nodemailer = require("nodemailer");

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || "smtp.gmail.com",
  port: parseInt(process.env.SMTP_PORT) || 587,
  secure: false,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

const createInvoice = async (req, res) => {
  try {
    const {
      customerName,
      customerEmail,
      customerAddress,
      accountNumber,
      upiId,
      invoiceDate,
      dueDate,
      items,
    } = req.body;

    if (!customerName || !customerEmail || !items || items.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Customer name, email, and items are required",
      });
    }

    const totalAmount = items.reduce(
      (acc, item) => acc + (parseFloat(item.price) || 0),
      0,
    );
    const invoiceNumber = `INV-${Math.floor(1000 + Math.random() * 9000)}`;

    const newInvoice = await Invoice.create({
      invoiceNumber,
      customerName,
      customerEmail,
      customerAddress: customerAddress || "",
      accountNumber: accountNumber || "", // <--- Saved
      upiId: upiId || "", // <--- Saved
      invoiceDate: invoiceDate || new Date().toISOString().split("T")[0],
      dueDate: dueDate || invoiceDate,
      items,
      totalAmount,
      createdBy: req.user.userId,
    });

    res.status(201).json({
      success: true,
      message: "Invoice created successfully",
      data: newInvoice,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getAllInvoices = async (req, res) => {
  try {
    const invoices = await Invoice.find().sort({ createdAt: -1 });
    res.status(200).json({
      success: true,
      total: invoices.length,
      data: invoices,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const deleteInvoice = async (req, res) => {
  try {
    const { invoiceId } = req.params;
    const invoice = await Invoice.findById(invoiceId);

    if (!invoice) {
      return res.status(404).json({
        success: false,
        message: "Invoice not found",
      });
    }

    await Invoice.findByIdAndDelete(invoiceId);

    res.status(200).json({
      success: true,
      message: "Invoice deleted successfully",
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const sendInvoiceEmail = async (req, res) => {
  try {
    const { invoiceId } = req.params;
    const { recipientEmail } = req.body;

    const invoice = await Invoice.findById(invoiceId);
    if (!invoice) {
      return res.status(404).json({
        success: false,
        message: "Invoice not found",
      });
    }

    const targetEmail = recipientEmail || invoice.customerEmail;
    if (!targetEmail) {
      return res.status(400).json({
        success: false,
        message: "Recipient email is required",
      });
    }

    const itemsHtml = invoice.items
      .map(
        (item) => `
        <tr>
          <td style="padding: 10px; border-bottom: 1px solid #e2e8f0;">${item.label}</td>
          <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #64748b;">${item.account}</td>
          <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; text-align: right; font-weight: bold;">₹ ${item.price.toLocaleString("en-IN")}</td>
        </tr>`,
      )
      .join("");

    // Payment Info Section for Email HTML
    const paymentInfoHtml =
      invoice.accountNumber || invoice.upiId
        ? `
      <div style="margin-top: 20px; padding: 12px; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; font-size: 12px;">
        <p style="margin: 0 0 6px 0; font-weight: bold; color: #334155;">Payment Information:</p>
        ${invoice.accountNumber ? `<p style="margin: 2px 0; color: #64748b;"><b>Bank A/C:</b> ${invoice.accountNumber}</p>` : ""}
        ${invoice.upiId ? `<p style="margin: 2px 0; color: #64748b;"><b>UPI ID:</b> ${invoice.upiId}</p>` : ""}
      </div>
    `
        : "";

    const mailOptions = {
      from: `"${process.env.EMAIL_FROM_NAME || "EcurveDigital"}" <${process.env.EMAIL_FROM_ADDRESS}>`,
      to: targetEmail,
      subject: `Official Tax Invoice [${invoice.invoiceNumber}] from EcurveDigital`,
      html: `
        <div style="font-family: Arial, sans-serif; color: #1e293b; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 12px;">
          <h2 style="color: #0ea5e9; margin-bottom: 5px;">ECURVE DIGITAL</h2>
          <p style="font-size: 12px; color: #64748b; margin-top: 0;">Official Tax Invoice & Bill Statement</p>
          
          <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
          
          <div style="display: flex; justify-content: space-between; margin-bottom: 20px;">
            <div>
              <p style="font-size: 11px; font-weight: bold; color: #94a3b8; text-transform: uppercase; margin-bottom: 4px;">Billed To:</p>
              <h3 style="margin: 0; font-size: 14px; font-weight: bold;">${invoice.customerName}</h3>
              <p style="font-size: 12px; color: #64748b; margin: 2px 0;">${invoice.customerAddress || ""}</p>
            </div>
            <div style="text-align: right;">
              <p style="margin: 0; font-weight: bold; font-size: 14px;">${invoice.invoiceNumber}</p>
              <p style="font-size: 12px; color: #64748b; margin: 2px 0;">Date: ${invoice.invoiceDate}</p>
              <p style="font-size: 12px; color: #64748b; margin: 2px 0;">Due Date: ${invoice.dueDate}</p>
            </div>
          </div>

          <table style="width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 10px;">
            <thead>
              <tr style="background-color: #f8fafc; color: #64748b; text-align: left;">
                <th style="padding: 10px; border-bottom: 2px solid #e2e8f0;">Description</th>
                <th style="padding: 10px; border-bottom: 2px solid #e2e8f0;">Account</th>
                <th style="padding: 10px; border-bottom: 2px solid #e2e8f0; text-align: right;">Amount</th>
              </tr>
            </thead>
            <tbody>
              ${itemsHtml}
            </tbody>
          </table>

          <div style="text-align: right; font-size: 14px; font-weight: bold; margin-bottom: 15px;">
            Total Due: <span style="color: #0ea5e9;">₹ ${invoice.totalAmount.toLocaleString("en-IN")}</span>
          </div>

          ${paymentInfoHtml}

          <p style="font-size: 11px; color: #94a3b8; text-align: center; border-top: 1px solid #e2e8f0; paddingTop: 15px; margin-top: 30px;">
            Thank you for your business! This is a system-generated invoice statement from EcurveDigital.
          </p>
        </div>
      `,
    };

    await transporter.sendMail(mailOptions);

    res.status(200).json({
      success: true,
      message: `Invoice successfully sent to ${targetEmail}`,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Failed to send email",
    });
  }
};

module.exports = {
  createInvoice,
  getAllInvoices,
  deleteInvoice,
  sendInvoiceEmail,
};
