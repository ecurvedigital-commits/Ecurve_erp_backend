const {
  COMPANY,
  MARGIN,
  COLORS,
  money,
  formatDate,
  renderPdf,
  text,
  letterhead,
  signatures,
} = require("./pdfKit");

const offerLetterPdf = (offer) =>
  renderPdf((doc) => {
    const full = doc.page.width - MARGIN * 2;
    const flow = (value, options = {}) => {
      text(doc, value, MARGIN, doc.y, { width: full, ...options });
      doc.moveDown(options.gap ?? 0.6);
    };
    const heading = (value) =>
      flow(value, { bold: true, size: 11, color: COLORS.brand, gap: 0.3 });

    letterhead(doc);
    const top = doc.y;
    text(doc, `Ref: ${offer.reference}`, MARGIN, top, { size: 9 });
    text(doc, `Date: ${formatDate(offer.issuedAt)}`, MARGIN, top, {
      size: 9,
      width: full,
      align: "right",
    });
    doc.moveDown();
    flow("To,", { gap: 0 });
    flow(offer.name, { bold: true, gap: 0 });
    if (offer.address) flow(offer.address, { gap: 0 });
    flow(offer.email, { gap: 1 });

    flow(`Subject: Offer of employment - ${offer.designation}`, { bold: true });
    flow(`Dear ${offer.name},`);
    flow(
      `We are pleased to offer you the position of ${offer.designation} in the ${offer.department} department at ${COMPANY.name}. We were impressed with your profile and look forward to having you on our team. The terms of this offer are set out below.`,
      { align: "justify" },
    );

    const rows = [
      ["Designation", offer.designation],
      ["Department", offer.department],
      ["Employment type", offer.employmentType],
      ["Work location", offer.location],
      ["Date of joining", formatDate(offer.joiningDate)],
      ["Monthly salary (gross)", money(offer.monthlySalary)],
      ["Annual salary (gross)", money(offer.monthlySalary * 12)],
      ["Probation period", `${offer.probationMonths} month(s)`],
      ["Notice period", `${offer.noticeDays} days`],
    ];
    const tableTop = doc.y;
    let y = tableTop;
    rows.forEach(([label, value], index) => {
      if (index % 2 === 0) doc.rect(MARGIN, y, full, 20).fill(COLORS.tint);
      text(doc, label, MARGIN + 10, y + 4, { size: 9.5, color: COLORS.muted });
      text(doc, value, MARGIN + 200, y + 4, { size: 9.5, bold: true, width: full - 210, height: 14, ellipsis: true });
      y += 20;
    });
    doc.rect(MARGIN, tableTop, full, y - tableTop).strokeColor(COLORS.line).stroke();
    doc.x = MARGIN;
    doc.y = y + 14;

    heading("Terms and conditions");
    [
      "Your working days are Monday to Saturday, during the office hours notified by the company. Attendance is recorded on the company system and salary is paid monthly according to it.",
      `You will be on probation for ${offer.probationMonths} month(s). Confirmation depends on satisfactory performance.`,
      `After confirmation, either side may end the employment with ${offer.noticeDays} days' written notice.`,
      "You must keep all company and client information confidential, during and after your employment. Work created in the course of your employment belongs to the company.",
      "This offer depends on verification of your documents: identity and address proof, educational certificates, previous employment documents (if any), photographs and bank details.",
      `Please accept this offer by signing a copy by ${formatDate(offer.acceptBy)}. It lapses if not accepted by then.`,
    ].forEach((term, index) =>
      flow(`${index + 1}. ${term}`, { size: 9.5, gap: 0.3 }),
    );
    if (offer.notes) {
      doc.moveDown(0.4);
      heading("Additional notes");
      flow(offer.notes, { size: 9.5 });
    }

    // Keep the sign-off and the acceptance together on one page.
    if (doc.y + 250 > doc.page.height - MARGIN) doc.addPage();
    doc.moveDown(0.5);
    flow("We welcome you to Ecurve and wish you a successful career with us.", { gap: 1 });
    const signTop = doc.y;
    signatures(doc, signTop);

    const accept = signTop + 118;
    text(doc, "Acceptance", MARGIN, accept, { bold: true, size: 11, color: COLORS.brand });
    text(
      doc,
      "I have read and understood the terms above and accept this offer of employment.",
      MARGIN,
      accept + 18,
      { size: 9.5, width: full },
    );
    text(doc, `Name: ${offer.name}`, MARGIN, accept + 56, { size: 9.5 });
    text(doc, "Signature: ______________", MARGIN + 200, accept + 56, { size: 9.5 });
    text(doc, "Date: ________", MARGIN + 390, accept + 56, { size: 9.5 });
  });

module.exports = offerLetterPdf;
