// Everyone who can be given a subtask. Admins only watch.
const ASSIGNEE_ROLES = [
  "employee",
  "trainer",
  "hr",
  "meeting_coordinator",
  "marketing_employee",
  "lead_generator",
  "content_creator",
];

const roleLabel = (role) =>
  String(role || "")
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ")
    .replace(/^Hr$/, "HR");

// Completing work needs picture proof.
const hasScreenshot = (files) =>
  (files || []).some((file) => file.mimetype?.startsWith("image/"));

module.exports = { ASSIGNEE_ROLES, roleLabel, hasScreenshot };
