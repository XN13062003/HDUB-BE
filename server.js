import express from "express";
import mongoose from "mongoose";
import dotenv from "dotenv";
import authRoutes from "./routes/auth.js";
import userRoutes from "./routes/user.js";
import serviceRoutes from "./routes/service.js";
import adminRoutes from "./routes/admin.js";
import videoRoutes from "./routes/videoProject.js";
import cors from "cors";
import paymentRoute from './routes/payment.js';

dotenv.config();

const app = express();
app.use(express.json());
app.use(cors({
    origin: "http://localhost:3000", // ❌ KHÔNG dùng '*'
    credentials: true               // ⭐ BẮT BUỘC
}));

// Kết nối MongoDB
mongoose
    .connect(process.env.MONGO_URI)
    .then(() => console.log("✅ MongoDB connected"))
    .catch((err) => console.error("❌ MongoDB connection error:", err));

// Routes
app.use("/api/auth", authRoutes);
app.use("/api/user", userRoutes);
app.use("/api/service", serviceRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/video-project", videoRoutes);
app.use('/api/payment', paymentRoute);
// Khởi chạy server
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));
