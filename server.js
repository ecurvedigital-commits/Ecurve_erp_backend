require("dotenv").config();

const app = require("./app");
const connectDB = require("./config/db");
const { initChatSocket } = require("./utils/chatSocket");
const { syncAllProjectProgress } = require("./utils/projectProgress");

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  try {
    await connectDB();

    const server = app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
    initChatSocket(server);
    syncAllProjectProgress().catch((error) =>
      console.error("Project progress sync failed:", error.message),
    );
  } catch (error) {
    console.error("Server failed to start:", error.message);
    process.exit(1);
  }
};

startServer();
