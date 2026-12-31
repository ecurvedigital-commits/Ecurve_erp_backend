const nodemailer = require("nodemailer");

const sendMail = (message) => {
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
    throw new Error("Email is not set up on the server");
  }
  const port = parseInt(process.env.SMTP_PORT, 10) || 587;
  return nodemailer
    .createTransport({
      host: process.env.SMTP_HOST || "smtp.gmail.com",
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      connectionTimeout: 20000,
      greetingTimeout: 20000,
      socketTimeout: 30000,
    })
    .sendMail({
      from: `"${process.env.EMAIL_FROM_NAME || "EcurveDigital"}" <${process.env.EMAIL_FROM_ADDRESS || process.env.SMTP_USER}>`,
      ...message,
    });
};

module.exports = { sendMail };
