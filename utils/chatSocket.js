const { Server } = require("socket.io");
const jwt = require("jsonwebtoken");

let io;

// Each signed-in user joins a room named after their id, so a message reaches
// every tab and device of the sender and the receiver.
const initChatSocket = (server) => {
  io = new Server(server, { cors: { origin: "*" } });
  io.use((socket, next) => {
    try {
      const decoded = jwt.verify(
        socket.handshake.auth?.token,
        process.env.JWT_SECRET || "fallback_secret_key",
      );
      socket.userId = String(decoded.userId);
      next();
    } catch {
      next(new Error("Unauthorized"));
    }
  });
  io.on("connection", (socket) => socket.join(socket.userId));
  return io;
};

const emitToUsers = (userIds, event, payload) => {
  const rooms = userIds.map(String);
  if (rooms.length) io?.to(rooms).emit(event, payload);
};

const emitChatMessage = (message) =>
  emitToUsers([message.from, message.to], "chat:message", message);

module.exports = { initChatSocket, emitChatMessage, emitToUsers };
