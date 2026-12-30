const path = require("path");
const PDFDocument = require("pdfkit");

// Noto Sans Devanagari covers both Hindi and English text.
const fontFile = (weight) =>
  require.resolve(
    `@expo-google-fonts/noto-sans-devanagari/${weight}/NotoSansDevanagari_${weight}.ttf`,
  );
const FONTS = {
  regular: fontFile("400Regular"),
  bold: fontFile("700Bold"),
};

const MARGIN = 40;
const IMAGE_MAX_HEIGHT = 340;

// Characters the font lacks (emoji and the like) are dropped instead of
// printing as empty boxes.
const clean = (value) =>
  String(value ?? "")
    .replace(/\r/g, "")
    .replace(/[^\n\x20-\x7E\u00A0-\u00FF\u0900-\u097F\u2013\u2014\u2018-\u201D\u2022\u20B9]/g, "");

const write = (doc, value, { bold = false, size = 10, color = "#111827" } = {}) => {
  doc
    .font(bold ? FONTS.bold : FONTS.regular)
    .fontSize(size)
    .fillColor(color)
    .text(clean(value));
};

const ensureSpace = (doc, height) => {
  if (doc.y + height > doc.page.height - MARGIN) doc.addPage();
};

const rule = (doc, color) => {
  doc
    .moveTo(MARGIN, doc.y)
    .lineTo(doc.page.width - MARGIN, doc.y)
    .strokeColor(color)
    .stroke();
  doc.moveDown(0.5);
};

const drawImage = async (doc, url, loadImage, caption) => {
  let image;
  try {
    image = doc.openImage(await loadImage(url));
  } catch (error) {
    write(doc, `${caption} could not be loaded: ${url}`, {
      size: 9,
      color: "#b91c1c",
    });
    return;
  }

  const width = doc.page.width - MARGIN * 2;
  const scale = Math.min(width / image.width, IMAGE_MAX_HEIGHT / image.height, 1);
  const height = image.height * scale;
  ensureSpace(doc, height + 20);
  write(doc, caption, { size: 8, color: "#6b7280" });
  const top = doc.y;
  doc.image(image, MARGIN, top, { width: image.width * scale, height });
  doc.x = MARGIN;
  doc.y = top + height + 10;
};

const statusColor = (status) =>
  status.startsWith("Completed")
    ? "#047857"
    : status === "Overdue"
      ? "#be123c"
      : "#b45309";

const writeSubtasks = (doc, subtasks) => {
  if (!subtasks.length) return;
  ensureSpace(doc, 90);
  write(doc, "Subtasks", { bold: true, size: 13 });
  for (const [index, item] of subtasks.entries()) {
    ensureSpace(doc, 70);
    write(doc, `${index + 1}. ${item.title}`, { bold: true });
    write(doc, `Project: ${item.project}`);
    if (item.details) write(doc, item.details);
    write(
      doc,
      `Assigned by ${item.trainerName} on ${item.assignedDate}, due ${item.dueDate}`,
      { size: 9, color: "#4b5563" },
    );
    write(doc, `Status: ${item.status}`, {
      bold: true,
      color: statusColor(item.status),
    });
    doc.moveDown(0.4);
  }
  rule(doc, "#d1d5db");
};

// employees: [{ name, designation, punchIn, punchOut, subtasks, entries }]
const writeDailyWorkPdf = async (stream, { date, employees, loadImage }) => {
  const doc = new PDFDocument({ size: "A4", margin: MARGIN });
  const done = new Promise((resolve, reject) => {
    stream.on("finish", resolve);
    stream.on("error", reject);
    // The client gave up on the download.
    stream.on("close", resolve);
  });
  doc.pipe(stream);

  write(doc, "Daily Work Report", { bold: true, size: 18 });
  write(doc, date, { size: 11, color: "#4b5563" });
  doc.moveDown();
  rule(doc, "#111827");

  if (!employees.length) {
    write(doc, "No attendance or work was recorded on this date.");
  }

  write(doc, "Summary", { bold: true, size: 12 });
  for (const employee of employees) {
    write(
      doc,
      `${employee.name}: ${employee.entries.length || "no"} task(s), ${employee.subtasks.length} subtask(s) (${employee.subtasks.filter((item) => item.status.startsWith("Completed")).length} completed), punch in ${employee.punchIn}, punch out ${employee.punchOut}`,
    );
  }

  for (const employee of employees.filter(
    (item) => item.entries.length || item.subtasks.length,
  )) {
    doc.addPage();
    write(doc, employee.name, { bold: true, size: 15 });
    write(
      doc,
      [
        employee.designation,
        `Punch in: ${employee.punchIn}`,
        `Punch out: ${employee.punchOut}`,
      ]
        .filter(Boolean)
        .join("   |   "),
      { size: 9, color: "#4b5563" },
    );
    doc.moveDown(0.5);
    rule(doc, "#111827");
    writeSubtasks(doc, employee.subtasks);

    for (const entry of employee.entries) {
      ensureSpace(doc, 90);
      write(doc, `Project: ${entry.project}`, { bold: true, size: 12 });
      write(doc, `${entry.title}  -  ${entry.time}`, { bold: true });
      if (entry.description) write(doc, entry.description);
      if (entry.link) write(doc, entry.link, { color: "#1d4ed8" });
      doc.moveDown(0.4);
      for (const [index, url] of entry.images.entries()) {
        await drawImage(
          doc,
          url,
          loadImage,
          `Screenshot ${index + 1} of ${entry.images.length}`,
        );
      }
      doc.moveDown(0.4);
      rule(doc, "#d1d5db");
    }
  }

  doc.end();
  await done;
};

module.exports = { writeDailyWorkPdf };
