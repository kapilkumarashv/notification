const express = require("express");
const bodyParser = require("body-parser");
const admin = require("firebase-admin");
const cors = require("cors");

// Initialize Firebase Admin with service account
const serviceAccount = require("./serviceAccountKey.json");

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
});

const db = admin.firestore();
const app = express();

// Middleware
app.use(cors());
app.use(bodyParser.json());

// ✅ Send notification to all users with fcmToken in concurrent chunks
app.post("/send-post-notification", async (req, res) => {
  try {
    const { title, body, data } = req.body;

    if (!title || !body) {
      return res.status(400).json({ error: "Title and body required" });
    }

    const usersSnapshot = await db.collection("Users").get();
    const tokens = [];

    usersSnapshot.forEach((doc) => {
      const userData = doc.data();
      if (userData.fcmToken) tokens.push(userData.fcmToken);
    });

    if (tokens.length === 0) {
      return res.json({ success: false, message: "No FCM tokens found" });
    }

    // Split tokens into chunks (e.g., 500 per batch)
    const chunkSize = 500;
    const allResults = [];

    for (let i = 0; i < tokens.length; i += chunkSize) {
      const chunk = tokens.slice(i, i + chunkSize);

      // Send concurrently within chunk
      const promises = chunk.map((token) => {
        const message = {
          notification: { title, body },
          data: data || {},
          token,
        };
        return admin.messaging()
          .send(message)
          .then((response) => ({ token, success: true, response }))
          .catch((error) => ({ token, success: false, error: error.message }));
      });

      const chunkResults = await Promise.all(promises);
      allResults.push(...chunkResults);
    }

    res.json({
      success: true,
      totalRecipients: tokens.length,
      results: allResults,
    });
  } catch (error) {
    console.error("❌ Error sending notifications:", error);
    res.status(500).json({ error: error.message });
  }
});

// ✅ Send notification to a single token
app.post("/send-notification", async (req, res) => {
  try {
    const { token, title, body, data } = req.body;

    if (!token) {
      return res.status(400).json({ error: "FCM token required" });
    }

    const message = {
      notification: { title, body },
      token,
      data: data || {},
    };

    const response = await admin.messaging().send(message);
    console.log("✅ Notification sent:", response);

    res.json({ success: true, response });
  } catch (error) {
    console.error("❌ Error sending notification:", error);
    res.status(500).json({ error: error.message });
  }
});

// Start server
const PORT = 5000;
app.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
});
