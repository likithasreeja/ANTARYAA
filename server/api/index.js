// Vercel entry point: connect to MongoDB (once per instance), then run the Express app.
const { app, connectDB } = require('../index');
const { isDbConnected } = require('../db');

let connecting = null;

module.exports = async (req, res) => {
  if (!isDbConnected()) {
    connecting = connecting || connectDB().finally(() => { connecting = null; });
    // On failure the app itself answers 503 "Database unavailable".
    await connecting.catch(() => {});
  }
  return app(req, res);
};
