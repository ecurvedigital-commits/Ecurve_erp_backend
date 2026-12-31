// Roles that no longer exist. Their old accounts cannot sign in or be listed.
const REMOVED_ROLES = ["content_creator", "lead_generator"];

// Everyone who can be given a subtask. Admins only watch.
const ASSIGNEE_ROLES = [
  "employee",
  "trainer",
  "hr",
  "meeting_coordinator",
  "marketing_employee",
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

module.exports = { REMOVED_ROLES, ASSIGNEE_ROLES, roleLabel, hasScreenshot };
