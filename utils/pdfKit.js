const path = require("path");
const PDFDocument = require("pdfkit");

// Noto Sans Devanagari has the rupee sign, which the built-in PDF fonts lack.
const fontFile = (weight) =>
  require.resolve(
    `@expo-google-fonts/noto-sans-devanagari/${weight}/NotoSansDevanagari_${weight}.ttf`,
  );

const COMPANY = {
  name: "Ecurve Private Limited",
  director: "Jitendar Chauhan",
  managingDirector: "Kanchan Chauhan",
  logo: path.join(__dirname, "..", "assets", "logo.png"),
};

const MARGIN = 48;
const COLORS = {
  ink: "#111827",
  muted: "#6b7280",
  line: "#d1d5db",
  brand: "#0f2a4a",
  accent: "#0ea5e9",
  tint: "#f3f6fa",
};

// Characters the font lacks are dropped instead of printing as empty boxes.
const clean = (value) =>
  String(value ?? "")
    .replace(/\r/g, "")
    .replace(/[^\n\x20-\x7E -ÿऀ-ॿ–—‘-”•₹]/g, "");

const money = (value) => `₹ ${Math.round(value || 0).toLocaleString("en-IN")}`;

const formatDate = (value) =>
  new Date(value).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });

// Draws the document with `draw` and resolves with the whole file.
const renderPdf = (draw) =>
  new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: MARGIN });
    const chunks = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.registerFont("regular", fontFile("400Regular"));
    doc.registerFont("bold", fontFile("700Bold"));
    try {
      draw(doc);
      doc.end();
    } catch (error) {
      reject(error);
    }
  });

const text = (doc, value, x, y, options = {}) => {
  const { bold = false, size = 10, color = COLORS.ink, ...rest } = options;
  doc
    .font(bold ? "bold" : "regular")
    .fontSize(size)
    .fillColor(color)
    .text(clean(value), x, y, rest);
};

const letterhead = (doc) => {
  const right = doc.page.width - MARGIN;
  doc.image(COMPANY.logo, MARGIN, 30, { height: 72 });
  text(doc, COMPANY.name.toUpperCase(), MARGIN + 100, 44, {
    bold: true,
    size: 17,
    color: COLORS.brand,
    width: right - MARGIN - 100,
    align: "right",
  });
  text(doc, "Private & Confidential", MARGIN + 100, 72, {
    size: 9,
    color: COLORS.muted,
    width: right - MARGIN - 100,
    align: "right",
  });
  doc.moveTo(MARGIN, 112).lineTo(right, 112).lineWidth(2).strokeColor(COLORS.accent).stroke();
  doc.lineWidth(1);
  doc.x = MARGIN;
  doc.y = 128;
};

// Director and Managing Director, side by side.
const signatures = (doc, y) => {
  const half = (doc.page.width - MARGIN * 2) / 2;
  text(doc, `For ${COMPANY.name}`, MARGIN, y, { bold: true });
  [
    [COMPANY.director, "Director"],
    [COMPANY.managingDirector, "Managing Director"],
  ].forEach(([name, title], index) => {
    const x = MARGIN + half * index;
    doc.moveTo(x, y + 58).lineTo(x + 170, y + 58).strokeColor(COLORS.ink).stroke();
    text(doc, name, x, y + 64, { bold: true });
    text(doc, title, x, y + 79, { size: 9, color: COLORS.muted });
  });
};

module.exports = {
  COMPANY,
  MARGIN,
  COLORS,
  money,
  formatDate,
  renderPdf,
  text,
  letterhead,
  signatures,
};
