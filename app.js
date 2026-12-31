const express = require("express");
const cors = require("cors");

const authRoutes = require("./routes/auth.routes");
const adminRoutes = require("./routes/admin.routes");
const hrRoutes = require("./routes/hr.routes");
const trainerRoutes = require("./routes/trainer.routes");
const employeeRoutes = require("./routes/employee.routes");
const contentCreatorRoutes = require("./routes/contentCreator.routes");
const attendanceRoutes = require("./routes/attendance.routes");
const taskRoutes = require("./routes/task.routes");
const leaveRoutes = require("./routes/leave.routes");
const announcementRoutes = require("./routes/announcement.routes");
const activeClientRoutes = require("./routes/activeClient.routes");
const clientPromiseRoutes = require("./routes/clientPromise.routes");
const clientProjectRoutes = require("./routes/clientProject.routes");
const hrmsRoutes = require("./routes/hrms.routes");
const leadRoutes = require("./routes/lead.routes");
const invoiceRoutes = require("./routes/invoice.routes"); // Naya Invoice route import kiya gaya hai
const marketingRoutes = require("./routes/marketing.routes");
const meetingCoordinatorRoutes = require("./routes/meetingCoordinator.routes");
const leadGeneratorRoutes = require("./routes/leadGenerator.routes");
const chatRoutes = require("./routes/chat.routes");
const projectReportRoutes = require("./routes/projectReport.routes");
const bscRoutes = require("./routes/bsc.routes");

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/api/auth", authRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/hr", hrRoutes);
app.use("/api/trainer", trainerRoutes);
app.use("/api/employee", employeeRoutes);
app.use("/api/content-creators", contentCreatorRoutes);
app.use("/api/attendance", attendanceRoutes);
app.use("/api/tasks", taskRoutes);
app.use("/api/leaves", leaveRoutes);
app.use("/api/announcements", announcementRoutes);
app.use("/api/active-clients", activeClientRoutes);
app.use("/api/client-promises", clientPromiseRoutes);
app.use("/api/client-followups", require("./routes/clientFollowUp.routes"));
app.use("/api/client-project", clientProjectRoutes);
app.use("/api/project-revenue", require("./routes/projectRevenue.routes"));
app.use("/api/hrms", hrmsRoutes);
app.use("/api/leads", leadRoutes);
app.use("/api/invoices", invoiceRoutes); // Naya Invoice route yahan mount kiya gaya hai
app.use("/api/marketing", marketingRoutes);
app.use("/api/meeting-coordinator", meetingCoordinatorRoutes);
app.use("/api/lead-generator", leadGeneratorRoutes);
app.use("/api/chat", chatRoutes);
app.use("/api/reports", projectReportRoutes);
app.use("/api/bsc", bscRoutes);
app.use("/api/daily-work", require("./routes/dailyWork.routes"));
app.use("/api/subtasks", require("./routes/subtask.routes"));
app.use("/api/project-updates", require("./routes/projectUpdate.routes"));
app.use("/api/salary-slips", require("./routes/salarySlip.routes"));
app.use("/api/offer-letters", require("./routes/offerLetter.routes"));

app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "Node.js API is running",
  });
});

module.exports = app;
