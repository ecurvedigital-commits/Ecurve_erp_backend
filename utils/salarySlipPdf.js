const {
  MARGIN,
  COLORS,
  money,
  formatDate,
  renderPdf,
  text,
  letterhead,
} = require("./pdfKit");
const amountInWords = require("./amountInWords");

const ROW = 22;

// Rows of [label, value] pairs in equal columns.
const grid = (doc, y, columns) => {
  const width = (doc.page.width - MARGIN * 2) / columns.length;
  const rows = Math.max(...columns.map((column) => column.length));
  columns.forEach((column, index) => {
    const x = MARGIN + width * index;
    column.forEach(([label, value], row) => {
      text(doc, label, x + 8, y + row * ROW + 5, { size: 9, color: COLORS.muted });
      text(doc, value, x + 105, y + row * ROW + 5, {
        size: 9,
        bold: true,
        width: width - 110,
        height: 14,
        ellipsis: true,
      });
    });
  });
  const height = rows * ROW + 6;
  doc.rect(MARGIN, y, doc.page.width - MARGIN * 2, height).strokeColor(COLORS.line).stroke();
  return y + height + 14;
};

// data: the snapshot saved on the slip.
const salarySlipPdf = (data) =>
  renderPdf((doc) => {
    const full = doc.page.width - MARGIN * 2;
    const half = full / 2;
    letterhead(doc);
    text(doc, `SALARY SLIP - ${data.month.toUpperCase()} ${data.year}`, MARGIN, 128, {
      bold: true,
      size: 13,
      width: full,
      align: "center",
    });

    let y = grid(doc, 156, [
      [
        ["Employee name", data.employee.name],
        ["Employee ID", data.employee.id],
        ["Designation", data.employee.designation],
      ],
      [
        ["Department", data.employee.department],
        ["Pay period", `${data.month} ${data.year}`],
        ["Issued on", formatDate(data.issuedAt)],
      ],
    ]);

    if (data.attendance) {
      const a = data.attendance;
      y = grid(doc, y, [
        [
          ["Days in month", a.daysInMonth],
          ["Working days", a.workingDays],
          ["Weekly offs", a.weekends],
          ["Payable days", a.payableDays],
        ],
        [
          ["Full days", a.present],
          ["Short leaves", a.shortLeave ?? 0],
          ["Half days", a.halfDay],
        ],
        [
          ["Days absent", a.absent],
          ["Paid leave", a.paidLeave],
          ["Unpaid leave", a.unpaidLeave],
        ],
      ]);
    }

    const table = (x, title, rows, total) => {
      doc.rect(x, y, half, ROW).fill(COLORS.brand);
      text(doc, title, x + 8, y + 5, { bold: true, color: "#ffffff" });
      text(doc, "Amount", x, y + 5, { bold: true, color: "#ffffff", width: half - 8, align: "right" });
      rows.forEach(([label, value], index) => {
        const top = y + ROW * (index + 1) + 5;
        text(doc, label, x + 8, top, { size: 9 });
        text(doc, money(value), x, top, { size: 9, width: half - 8, align: "right" });
      });
      const bottom = y + ROW * 4;
      doc.rect(x, bottom, half, ROW).fill(COLORS.tint);
      text(doc, `Total ${title.toLowerCase()}`, x + 8, bottom + 5, { bold: true });
      text(doc, money(total), x, bottom + 5, { bold: true, width: half - 8, align: "right" });
      doc.rect(x, y, half, ROW * 5).strokeColor(COLORS.line).stroke();
    };
    table(MARGIN, "Earnings", data.earnings, data.grossEarnings);
    table(MARGIN + half, "Deductions", data.deductions, data.totalDeductions);
    y += ROW * 5 + 16;

    doc.rect(MARGIN, y, full, 54).fill(COLORS.tint);
    text(doc, "NET PAY", MARGIN + 12, y + 8, { bold: true, size: 12, color: COLORS.brand });
    text(doc, money(data.netPay), MARGIN, y + 6, {
      bold: true,
      size: 15,
      color: COLORS.brand,
      width: full - 12,
      align: "right",
    });
    text(doc, amountInWords(data.netPay), MARGIN + 12, y + 31, { size: 9, width: full - 24 });

    text(doc, "This is a computer generated salary slip and does not require a signature.", MARGIN, doc.page.height - 80, {
      size: 8,
      color: COLORS.muted,
      width: full,
      align: "center",
      lineBreak: false,
    });
  });

module.exports = salarySlipPdf;
