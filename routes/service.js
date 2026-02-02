import express from "express";
import axios from "axios";
import FormData from "form-data";
import fs from "fs";
import { verifyToken } from "./user.js";
import multer from "multer";
import User from "../models/User.js";
import ApiUse from "../models/Api-use.js"; // Đã import model thống kê

const router = express.Router();
const upload = multer(); // Lưu file tạm trong memory

/* ============================================
   📌 Helper Function: Cập nhật thống kê sử dụng API
   Sử dụng $inc để cộng dồn dữ liệu vào MongoDB
============================================ */
const updateUsageStats = async (userId, serviceType, duration = 0, size = 0) => {
    try {
        await ApiUse.findOneAndUpdate(
            { userId },
            {
                $inc: {
                    [`${serviceType}.callCount`]: 1,
                    [`${serviceType}.totalDuration`]: duration,
                    [`${serviceType}.totalSize`]: size,
                    "summary.totalCalls": 1,
                    "summary.totalDuration": duration,
                    "summary.totalSize": size
                }
            },
            { upsert: true }
        );
    } catch (err) {
        console.error(`❌ Lỗi update thống kê cho ${serviceType}:`, err.message);
    }
};

/* ============================================
   📌 Text-to-Speech (TTS)
============================================ */
router.post("/tts", verifyToken, async (req, res) => {
    try {
        const { text, model = "vi" } = req.body;

        if (!text || !text.trim()) {
            return res.status(400).json({ message: "Thiếu text" });
        }

        const fixedModels = ["vi", "en_female", "en_male", "zh"];
        const isCustomModel = !fixedModels.includes(model);
        const userRole = req.user?.role || "user";

        if ((model === "zh" || isCustomModel) && userRole !== "premium") {
            return res.status(403).json({ message: "Chỉ user premium mới được sử dụng model này" });
        }

        const response = await axios.post(
            `${process.env.SERVICE_ADDRESS}/api/tts`,
            { text, model },
            { responseType: "arraybuffer" }
        );

        // Cập nhật thống kê TTS (size là độ dài buffer audio)
        const user = await User.findOne({ accountId: req.user.id });
        if (user) {
            await updateUsageStats(user._id, "tts", 0, response.data.byteLength);
        }

        res.setHeader("Content-Type", "audio/wav");
        res.setHeader("Content-Length", response.data.length);
        return res.status(200).send(Buffer.from(response.data));
    } catch (err) {
        console.error("❌ TTS backend error:", err.message);
        return res.status(500).json({ message: "Lỗi TTS backend" });
    }
});

/* ============================================
   📌 Speech-to-Text (STT)
============================================ */
router.post("/stt", verifyToken, upload.single("audio"), async (req, res) => {
    try {
        if (req.user.role !== "premium") {
            return res.status(403).json({ message: "Chỉ premium mới được sử dụng STT" });
        }

        if (!req.file) {
            return res.status(400).json({ message: "Thiếu file audio" });
        }

        const duration = parseFloat(req.body.duration) || 0;
        const cost = Math.ceil(duration / 180) * 2;

        const user = await User.findOne({ accountId: req.user.id });
        if (!user) return res.status(404).json({ message: "User không tồn tại" });

        if (user.token < cost) {
            return res.status(400).json({ message: "Không đủ token", required: cost, current: user.token });
        }

        user.token -= cost;
        await user.save();

        const form = new FormData();
        form.append("audio", req.file.buffer, {
            filename: req.file.originalname,
            contentType: req.file.mimetype,
        });
        form.append("language", req.body.language || "vi");

        const response = await axios.post(
            `${process.env.SERVICE_ADDRESS}/api/stt`,
            form,
            { headers: { ...form.getHeaders(), Authorization: req.headers.authorization } }
        );

        // Cập nhật thống kê STT (dùng size của file upload lên)
        await updateUsageStats(user._id, "stt", duration, req.file.size);

        res.json({
            ...response.data,
            tokenUsed: cost,
            tokenLeft: user.token
        });
    } catch (err) {
        console.error("STT error:", err);
        res.status(500).json({ message: "Lỗi STT" });
    }
});

/* ============================================
   📌 Quick Dub
============================================ */
router.post("/quick-dub", verifyToken, upload.single("video"), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ message: "Thiếu file video" });
        }

        // Lấy duration từ body (FE cần gửi kèm khi upload)
        const duration = parseFloat(req.body.duration) || 0;

        const form = new FormData();
        form.append("video", req.file.buffer, { filename: req.file.originalname });
        form.append("voice_model", req.body.voiceModel);
        form.append("source_lang", req.body.sourceLang);
        form.append("target_lang", req.body.targetLang);

        const response = await axios.post(
            `${process.env.SERVICE_ADDRESS}/api/quick-dub`,
            form,
            {
                headers: { ...form.getHeaders(), Authorization: req.headers.authorization },
                responseType: "arraybuffer"
            }
        );

        // Cập nhật thống kê Quick Dub (size của video kết quả)
        const user = await User.findOne({ accountId: req.user.id });
        if (user) {
            await updateUsageStats(user._id, "quickdub", duration, response.data.byteLength);
        }

        res.setHeader("Content-Type", "video/mp4");
        return res.send(Buffer.from(response.data));
    } catch (err) {
        console.error("QuickDub error:", err);
        res.status(500).json({ message: "Lỗi QuickDub" });
    }
});

/* ============================================
   📌 Translate (Chỉ Proxy, không cần lưu size vào ApiUse)
============================================ */
router.post("/translate", verifyToken, async (req, res) => {
    try {
        const { segments, sourceLang, targetLang } = req.body;
        const response = await axios.post(
            `${process.env.SERVICE_ADDRESS}/api/translate`,
            { segments, source_lang: sourceLang, target_lang: targetLang },
            { headers: { "Content-Type": "application/json" } }
        );
        res.json({ translated_segments: response.data });
    } catch (err) {
        res.status(500).json({ message: "Lỗi Translate" });
    }
});

/* ============================================
   📌 Test API service
============================================ */
router.get("/test", verifyToken, async (req, res) => {
    console.log("SERVICE_ADDRESS =", process.env.SERVICE_ADDRESS);
    res.json({ message: "Service route hoạt động!" });
});

export default router;