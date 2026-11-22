const DAY_IN_MS = 24 * 60 * 60 * 1000;
// Start the CL policy in December 2026; earlier unused quotas do not carry over.
const CL_POLICY_START_MONTH = Date.UTC(2026, 11, 1);

const isCasualLeaveType = (leaveType) =>
  typeof leaveType === "string" &&
  ["cl", "casual leave"].includes(leaveType.trim().toLowerCase());

const getLeaveDaysInMonth = (leave, year, monthIndex) => {
  const monthStart = Date.UTC(year, monthIndex, 1);
  const nextMonthStart = Date.UTC(year, monthIndex + 1, 1);
  const start = new Date(leave.startDate);
  const end = new Date(leave.endDate);
  const leaveStart = Date.UTC(
    start.getUTCFullYear(),
    start.getUTCMonth(),
    start.getUTCDate(),
  );
  const leaveEnd = Date.UTC(
    end.getUTCFullYear(),
    end.getUTCMonth(),
    end.getUTCDate(),
  );
  const firstDay = Math.max(monthStart, leaveStart);
  const lastDay = Math.min(nextMonthStart - DAY_IN_MS, leaveEnd);
  const days = [];

  for (
    let timestamp = firstDay;
    timestamp <= lastDay;
    timestamp += DAY_IN_MS
  ) {
    days.push(new Date(timestamp).getUTCDate());
  }

  return days;
};

const getCasualLeaveQuota = (leaves, year, monthIndex, employeeCreatedAt) => {
  const targetMonthStart = Date.UTC(year, monthIndex, 1);
  if (targetMonthStart < CL_POLICY_START_MONTH) {
    return {
      casualLeaveAllowance: 0,
      casualLeaveCarriedForward: 0,
      casualLeaveUsed: 0,
      casualLeavePending: 0,
      casualLeaveRemaining: 0,
      casualLeaveAvailable: false,
    };
  }

  const createdAt = new Date(employeeCreatedAt);
  const employeeStartMonth = Number.isNaN(createdAt.getTime())
    ? CL_POLICY_START_MONTH
    : Date.UTC(createdAt.getUTCFullYear(), createdAt.getUTCMonth(), 1);
  const firstMonthStart = Math.max(
    CL_POLICY_START_MONTH,
    employeeStartMonth,
  );

  let balance = 0;
  for (
    let monthStart = firstMonthStart;
    monthStart <= targetMonthStart;
    monthStart = Date.UTC(
      new Date(monthStart).getUTCFullYear(),
      new Date(monthStart).getUTCMonth() + 1,
      1,
    )
  ) {
    const date = new Date(monthStart);
    const currentYear = date.getUTCFullYear();
    const currentMonth = date.getUTCMonth();
    const allowance = Math.min(2, balance + 1);
    let approvedDays = 0;
    let pendingDays = 0;

    for (const leave of leaves) {
      if (!isCasualLeaveType(leave.leaveType)) {
        continue;
      }

      const daysInMonth = getLeaveDaysInMonth(
        leave,
        currentYear,
        currentMonth,
      ).length;
      if (leave.status === "approved") {
        approvedDays += daysInMonth;
      } else if (leave.status === "pending") {
        pendingDays += daysInMonth;
      }
    }

    balance = Math.max(0, allowance - approvedDays - pendingDays);

    if (monthStart === targetMonthStart) {
      return {
        casualLeaveAllowance: allowance,
        casualLeaveCarriedForward: allowance - 1,
        casualLeaveUsed: approvedDays,
        casualLeavePending: pendingDays,
        casualLeaveRemaining: balance,
        casualLeaveAvailable: balance > 0,
      };
    }
  }

  return {
    casualLeaveAllowance: 0,
    casualLeaveCarriedForward: 0,
    casualLeaveUsed: 0,
    casualLeavePending: 0,
    casualLeaveRemaining: 0,
    casualLeaveAvailable: false,
  };
};

module.exports = {
  getCasualLeaveQuota,
  getLeaveDaysInMonth,
  isCasualLeaveType,
};
