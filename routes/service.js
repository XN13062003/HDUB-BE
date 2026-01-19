import express from "express";
import axios from "axios";
import FormData from "form-data";
import fs from "fs";
import { verifyToken } from "./user.js"; // dùng middleware verifyToken đã viết sẵn
import multer from "multer";
import User from "../models/User.js";

const router = express.Router();
const upload = multer(); // Lưu file tạm trong memory

/* ============================================
   📌 Text-to-Speech (TTS)
   → POST /api/service/tts
   → body: { text, model }
============================================ */

router.post("/tts", verifyToken, async (req, res) => {
    try {
        const { text, model = "vi" } = req.body;

        if (!text || !text.trim()) {
            return res.status(400).json({ message: "Thiếu text" });
        }

        const fixedModels = ["vi", "en_female", "en_male", "zh"];
        const isCustomModel = !fixedModels.includes(model);
        const isZh = model === "zh";

        // 🔥 Lấy role trực tiếp từ JWT do verifyToken gán
        const userRole = req.user?.role || "user";

        // Chỉ premium được dùng zh hoặc custom model
        if ((isZh || isCustomModel) && userRole !== "premium") {
            return res.status(403).json({
                message: "Chỉ user premium mới được sử dụng model này",
            });
        }


        // Gọi service Python TTS
        const response = await axios.post(
            `${process.env.SERVICE_ADDRESS}/api/tts`,
            { text, model },
            { responseType: "arraybuffer" }
        );

        res.setHeader("Content-Type", "audio/wav");
        res.setHeader("Content-Length", response.data.length);

        return res.status(200).send(Buffer.from(response.data));
    } catch (err) {
        console.error("❌ TTS backend error:", err.message);
        if (err.response) {
            console.error("Service status:", err.response.status);
            console.error("Service data:", err.response.data);
        }
        return res.status(500).json({ message: "Lỗi TTS backend" });
    }
});



/* ============================================
   📌 Speech-to-Text (STT)
   → POST /api/service/stt
   → form-data: audio
============================================ */
router.post("/stt",verifyToken,upload.single("audio"),
    async (req, res) => {
        try {
            /* =========================
               1️⃣ Check role ADMIN
            ========================= */
            if (req.user.role !== "premium") {
                return res.status(403).json({
                    message: "Chỉ premium mới được sử dụng STT"
                });
            }

            if (!req.file) {
                return res.status(400).json({ message: "Thiếu file audio" });
            }

            const duration = req.body.duration; // seconds
            const cost = Math.ceil(duration / 180) * 8;

            /* =========================
               3️⃣ Check & trừ token
            ========================= */
            const user = await User.findOne({ accountId: req.user.id });
            if (!user) {
                return res.status(404).json({ message: "User không tồn tại" });
            }

            if (user.token < cost) {
                return res.status(400).json({
                    message: "Không đủ token",
                    required: cost,
                    current: user.token
                });
            }

            // trừ token TRƯỚC (chống spam)
            user.token -= cost;
            await user.save();

            /* =========================
               4️⃣ Gọi STT service
            ========================= */
            const form = new FormData();
            form.append("audio", req.file.buffer, {
                filename: req.file.originalname,
                contentType: req.file.mimetype,
            });

            const language = req.body.language || "vi";
            form.append("language", language);

            const response = await axios.post(
                `${process.env.SERVICE_ADDRESS}/api/stt`,
                form,
                {
                    headers: {
                        ...form.getHeaders(),
                        Authorization: req.headers.authorization,
                    },
                }
            );

            res.json({
                ...response.data,
                tokenUsed: cost,
                tokenLeft: user.token
            });
        } catch (err) {
            console.error("STT error:", err);
            res.status(500).json({ message: "Lỗi STT" });
        }
    }
);

/* ============================================
   📌 Translate
   → POST /api/service/translate
   → body: { text, sourceLang, targetLang }
============================================ */
router.post("/translate", verifyToken, async (req, res) => {
    try {
        const { segments, sourceLang, targetLang } = req.body;

        const response = await axios.post(
            `${process.env.SERVICE_ADDRESS}/api/translate`,
            {
                segments: segments, // Chuyển tiếp mảng
                source_lang: sourceLang,
                target_lang: targetLang,
            },
            { headers: { "Content-Type": "application/json" } }
        );

        res.json({ translated_segments: response.data });
    } catch (err) {
        res.status(500).json({ message: "Lỗi Translate" });
    }
});

/* ============================================
   📌 Quick Dub
   → POST /api/service/quick-dub
   → form-data: video, voiceModel, sourceLang, targetLang
============================================ */
router.post("/quick-dub", verifyToken, upload.single("video"), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ message: "Thiếu file video" });
        }

        const form = new FormData();
        form.append("video", req.file.buffer, { filename: req.file.originalname });
        form.append("voice_model", req.body.voiceModel);
        form.append("source_lang", req.body.sourceLang);
        form.append("target_lang", req.body.targetLang);

        const response = await axios.post(
            `${process.env.SERVICE_ADDRESS}/api/quick-dub`,
            form,
            {
                headers: {
                    ...form.getHeaders(),
                    Authorization: req.headers.authorization
                },
                responseType: "arraybuffer"
            }
        );

        res.setHeader("Content-Type", "video/mp4");
        res.send(response.data);
    } catch (err) {
        console.error("QuickDub error:", err);
        res.status(500).json({ message: "Lỗi QuickDub" });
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
