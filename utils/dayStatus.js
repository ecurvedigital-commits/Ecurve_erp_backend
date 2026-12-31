// How a day with an attendance record counts. A full day is 9 working hours.
const FULL_DAY_HOURS = 9;
const SHORT_LEAVE_HOURS = 7;
const HALF_DAY_HOURS = 5;

const workedHours = (record) => {
  const stored = parseFloat(record.totalHours);
  if (Number.isFinite(stored)) return stored;
  if (!record.punchInTime || !record.punchOutTime) return null;
  return (new Date(record.punchOutTime) - new Date(record.punchInTime)) / 36e5;
};

// "Present", "Short Leave", "Half Day" or "Absent". A day marked present
// without both punch times stays a full day, and Sunday work is never cut.
const getDayStatus = (record, { isSunday = false } = {}) => {
  if (record.attendanceStatus === "absent") return "Absent";
  if (
    !record.attendanceStatus &&
    !record.punchOutTime &&
    !record.punchOutFormattedTime
  ) {
    return "Absent";
  }

  const hours = workedHours(record);
  if (isSunday || hours === null || hours >= FULL_DAY_HOURS) return "Present";
  if (hours >= SHORT_LEAVE_HOURS) return "Short Leave";
  if (hours >= HALF_DAY_HOURS) return "Half Day";
  return "Absent";
};

module.exports = { getDayStatus };
