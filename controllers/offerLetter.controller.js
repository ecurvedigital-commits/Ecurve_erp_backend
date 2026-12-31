const mongoose = require("mongoose");
const OfferLetter = require("../models/offerLetter.model");
const User = require("../models/user.model");
const Notification = require("../models/notification.model");
const offerLetterPdf = require("../utils/offerLetterPdf");
const { sendMail } = require("../utils/mailer");
const { COMPANY } = require("../utils/pdfKit");

const DAY = 24 * 60 * 60 * 1000;

const fail = (res, status, message) =>
  res.status(status).json({ success: false, message });
const serverError = (res, error) =>
  fail(res, 500, error.message || "Server error");
const text = (value) => (typeof value === "string" ? value.trim() : "");
const escapeHtml = (value) =>
  value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

// Returns { offer } or { error }.
const readOffer = (body = {}) => {
  const offer = {
    name: text(body.name),
    email: text(body.email).toLowerCase(),
    address: text(body.address),
    designation: text(body.designation),
    department: text(body.department),
    employmentType: text(body.employmentType) || "Full-time",
    location: text(body.location),
    joiningDate: new Date(body.joiningDate),
    monthlySalary: Number(body.monthlySalary),
    probationMonths: Number(body.probationMonths ?? 3),
    noticeDays: Number(body.noticeDays ?? 30),
    notes: text(body.notes).slice(0, 600),
  };
  if (
    !offer.name ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(offer.email) ||
    !offer.designation ||
    !offer.department ||
    !offer.location
  ) {
    return { error: "Name, email, designation, department and location are required" };
  }
  if (Number.isNaN(offer.joiningDate.getTime())) {
    return { error: "Joining date is required" };
  }
  if (!(offer.monthlySalary > 0)) return { error: "Enter the monthly salary" };
  if (!(offer.probationMonths >= 0) || !(offer.noticeDays >= 0)) {
    return { error: "Probation and notice period cannot be negative" };
  }

  offer.issuedAt = new Date();
  // A week to accept, but never after the joining date.
  offer.acceptBy = new Date(
    Math.max(
      Math.min(offer.issuedAt.getTime() + 7 * DAY, offer.joiningDate.getTime()),
      offer.issuedAt.getTime(),
    ),
  );
  offer.reference = `ECV/OFR/${offer.issuedAt.getFullYear()}/${new mongoose.Types.ObjectId()
    .toString()
    .slice(-6)
    .toUpperCase()}`;
  return { offer };
};

const fileName = (name) =>
  `offer-letter-${name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.pdf`;

const sendPdf = (res, pdf, name) => {
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${fileName(name)}"`);
  return res.send(pdf);
};

const previewOffer = async (req, res) => {
  try {
    const { offer, error } = readOffer(req.body);
    if (error) return fail(res, 400, error);
    return sendPdf(res, await offerLetterPdf(offer), offer.name);
  } catch (error) {
    return serverError(res, error);
  }
};

const createOffer = async (req, res) => {
  try {
    const { offer, error } = readOffer(req.body);
    if (error) return fail(res, 400, error);
    const recipient = await User.findOne({ email: offer.email }).select("_id").lean();
    const pdf = await offerLetterPdf(offer);
    const created = await OfferLetter.create({
      ...offer,
      recipientId: recipient?._id || null,
      sentBy: req.user.userId,
    });

    if (recipient) {
      await Notification.create({
        recipientId: recipient._id,
        senderId: req.user.userId,
        type: "offer_letter",
        title: "Offer letter received",
        message: "Your offer letter is ready to download from your dashboard.",
      }).catch((notifyError) =>
        console.error("Offer letter notification failed:", notifyError.message),
      );
    }

    // The letter is saved either way; say so when the email does not go.
    let emailError = "";
    try {
      await sendMail({
        to: offer.email,
        subject: `Offer of employment - ${COMPANY.name}`,
        html: `<p>Dear ${escapeHtml(offer.name)},</p><p>We are pleased to offer you the position of <b>${escapeHtml(offer.designation)}</b> at ${COMPANY.name}. Your offer letter is attached.</p><p>Regards,<br/>${COMPANY.name}</p>`,
        attachments: [{ filename: fileName(offer.name), content: pdf }],
      });
      created.emailedAt = new Date();
      await created.save();
    } catch (mailError) {
      emailError = mailError.message;
      console.error("Offer letter email failed:", mailError.message);
    }

    return res.status(201).json({
      success: true,
      emailed: !emailError,
      message: emailError
        ? `Offer letter saved, but the email could not be sent (${emailError}). Download it and send it yourself.`
        : `Offer letter emailed to ${offer.email}`,
      data: created,
    });
  } catch (error) {
    return serverError(res, error);
  }
};

// Admins see every letter, trainers the ones they sent.
const listOffers = async (req, res) => {
  try {
    const offers = await OfferLetter.find(
      req.user.role === "admin" ? {} : { sentBy: req.user.userId },
    )
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    return res.json({ success: true, offers });
  } catch (error) {
    return serverError(res, error);
  }
};

const listMine = async (req, res) => {
  try {
    const offers = await OfferLetter.find({ recipientId: req.user.userId })
      .select("designation reference issuedAt")
      .sort({ createdAt: -1 })
      .lean();
    return res.json({ success: true, offers });
  } catch (error) {
    return serverError(res, error);
  }
};

const downloadOffer = async (req, res) => {
  try {
    const offer = mongoose.isValidObjectId(req.params.offerId)
      ? await OfferLetter.findById(req.params.offerId).lean()
      : null;
    const { userId, role } = req.user;
    const allowed =
      offer &&
      (role === "admin" ||
        String(offer.recipientId) === userId ||
        String(offer.sentBy) === userId);
    if (!allowed) return fail(res, 404, "Offer letter not found");
    return sendPdf(res, await offerLetterPdf(offer), offer.name);
  } catch (error) {
    return serverError(res, error);
  }
};

module.exports = { previewOffer, createOffer, listOffers, listMine, downloadOffer };
