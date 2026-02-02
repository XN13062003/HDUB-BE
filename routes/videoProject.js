import express from "express";
import fs from "fs";
import path from "path";
import multer from "multer";
import { v2 as cloudinary } from "cloudinary";
import dotenv from "dotenv";
import axios from "axios";
import FormData from "form-data";
import ApiUse from "../models/Api-use.js"; // Đảm bảo đường dẫn đúng
// Nạp biến môi trường
dotenv.config();

import VideoProject from "../models/VideoProject.js";
import Sentence from "../models/Sentence.js";
import User from "../models/User.js"; // Đảm bảo import User model
import { verifyToken, verifyPremium } from "./user.js";

const router = express.Router();

/* ============================================
   ☁️ CLOUDINARY CONFIG
============================================ */
const cloudinaryConfig = () => {
    cloudinary.config({
        cloud_name: process.env.CLOUDINARY_NAME,
        api_key: process.env.CLOUDINARY_API_KEY,
        api_secret: process.env.CLOUDINARY_API_SECRET,
    });
};
cloudinaryConfig();

/* ============================================
   📦 MULTER CONFIG
============================================ */
const UPLOAD_PATH = path.join(process.cwd(), "uploads");
const RESULTS_PATH = path.join(process.cwd(), "public", "results");

[fs, path].forEach(() => {
    if (!fs.existsSync(UPLOAD_PATH)) fs.mkdirSync(UPLOAD_PATH, { recursive: true });
    if (!fs.existsSync(RESULTS_PATH)) fs.mkdirSync(RESULTS_PATH, { recursive: true });
});

const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOAD_PATH),
    filename: (req, file, cb) => cb(null, `upload_${Date.now()}_${file.originalname}`),
});

const uploadVideo = multer({
    storage,
    limits: { fileSize: 100 * 1024 * 1024 },
    fileFilter(req, file, cb) {
        if (!file.mimetype.startsWith("video/")) return cb(new Error("Chỉ cho phép upload video"));
        cb(null, true);
    },
});

/* ============================================
   🔐 Middleware xác thực chung
============================================ */
router.use(verifyToken);

/* ============================================
   📌 VIDEO PROJECT ROUTES
============================================ */

router.post("/", verifyPremium, uploadVideo.single("video"), async (req, res) => {
    try {
        if (!req.file) return res.status(400).json({ message: "Thiếu file video" });
        const { title } = req.body;
        cloudinaryConfig();

        const result = await cloudinary.uploader.upload(req.file.path, {
            resource_type: "video",
            folder: "video_projects",
        });

        const project = await VideoProject.create({
            title: title || req.file.originalname,
            owner: req.user.id,
            videoPath: result.secure_url,
            cloudinary_id: result.public_id,
        });

        if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
        res.status(201).json({ data: project });
    } catch (err) {
        if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
        res.status(500).json({ message: "Upload thất bại: " + err.message });
    }
});

router.get("/", async (req, res) => {
    try {
        const projects = await VideoProject.find({ owner: req.user.id }).sort({ createdAt: -1 });
        res.json({ data: projects });
    } catch (err) {
        res.status(500).json({ message: "Lỗi server" });
    }
});

router.get("/:id", async (req, res) => {
    try {
        const project = await VideoProject.findOne({ _id: req.params.id, owner: req.user.id });
        if (!project) return res.status(404).json({ message: "Không tìm thấy" });
        res.json({ data: project });
    } catch (err) {
        res.status(500).json({ message: "Lỗi server" });
    }
});

router.put("/:id", async (req, res) => {
    try {
        const { title, defaultModel } = req.body;
        const project = await VideoProject.findOneAndUpdate(
            { _id: req.params.id, owner: req.user.id },
            { title, defaultModel },
            { new: true }
        );
        if (!project) return res.status(404).json({ message: "Không tìm thấy" });
        res.json({ data: project });
    } catch (err) {
        res.status(500).json({ message: "Cập nhật thất bại" });
    }
});

router.delete("/:id", async (req, res) => {
    try {
        const project = await VideoProject.findOne({ _id: req.params.id, owner: req.user.id });
        if (!project) return res.status(404).json({ message: "Không tìm thấy" });

        if (project.cloudinary_id) {
            cloudinaryConfig();
            await cloudinary.uploader.destroy(project.cloudinary_id, { resource_type: "video" });
        }
        await Sentence.deleteMany({ videoProject: project._id });
        await project.deleteOne();
        res.json({ message: "Đã xoá project thành công" });
    } catch (err) {
        res.status(500).json({ message: "Lỗi khi xóa" });
    }
});

/* ============================================
   📌 SENTENCE ROUTES
============================================ */
router.post("/:projectId/sentence", async (req, res) => {
    try {
        const { startTime, endTime, model, Text } = req.body;
        const project = await VideoProject.findOne({ _id: req.params.projectId, owner: req.user.id });
        if (!project) return res.status(404).json({ message: "Project không tồn tại" });

        const sentence = await Sentence.create({
            videoProject: project._id,
            startTime,
            endTime,
            model: model || project.defaultModel,
            Text,
        });
        res.status(201).json({ data: sentence });
    } catch (err) {
        res.status(500).json({ message: "Tạo sentence thất bại" });
    }
});

router.get("/:projectId/sentence", async (req, res) => {
    try {
        const sentences = await Sentence.find({ videoProject: req.params.projectId }).sort({ startTime: 1 });
        res.json({ data: sentences });
    } catch (err) {
        res.status(500).json({ message: "Lỗi server" });
    }
});

router.put("/sentence/:id", async (req, res) => {
    try {
        const sentence = await Sentence.findById(req.params.id).populate("videoProject");
        if (!sentence || sentence.videoProject.owner.toString() !== req.user.id) {
            return res.status(403).json({ message: "Không có quyền" });
        }
        Object.assign(sentence, req.body);
        await sentence.save();
        res.json({ data: sentence });
    } catch (err) {
        res.status(500).json({ message: "Lỗi server" });
    }
});

router.delete("/sentence/:id", async (req, res) => {
    try {
        const sentence = await Sentence.findById(req.params.id).populate("videoProject");
        if (!sentence || sentence.videoProject.owner.toString() !== req.user.id) {
            return res.status(403).json({ message: "Không có quyền" });
        }
        await sentence.deleteOne();
        res.json({ message: "Đã xoá" });
    } catch (err) {
        res.status(500).json({ message: "Lỗi server" });
    }
});


/* ============================================
   🚀 PREMIUM DUBBING SERVICE
============================================ */
router.post('/premium-dub', verifyToken, verifyPremium, async (req, res) => {
    let currentUser = null;
    let tokensDeducted = 0;

    try {
        const { projectId, sentences, duration } = req.body;
        const authId = req.user.id;
        const videoDuration = parseFloat(duration) || 0; // Chuyển duration về số

        // 1. Kiểm tra đầu vào & User
        if (!sentences) return res.status(400).json({ message: "Thiếu kịch bản lồng tiếng" });

        currentUser = await User.findOne({ accountId: authId });
        if (!currentUser) return res.status(404).json({ message: "Không tìm thấy người dùng" });

        // 2. Tính toán & Trừ Token
        const tokensNeeded = Math.ceil(videoDuration / 180) * 5;
        if (currentUser.token < tokensNeeded) {
            return res.status(403).json({ message: `Tài khoản cần ${tokensNeeded} tokens (Hiện có: ${currentUser.token})` });
        }

        const project = await VideoProject.findById(projectId);
        if (!project || !project.videoPath) return res.status(404).json({ message: "Dự án không tồn tại" });

        // Tạm trừ token
        currentUser.token -= tokensNeeded;
        tokensDeducted = tokensNeeded;
        await currentUser.save();

        // 3. Tạo Stream từ Cloudinary
        const videoStream = await axios({
            method: 'get',
            url: project.videoPath,
            responseType: 'stream'
        });

        const form = new FormData();
        form.append('video', videoStream.data, { filename: 'input.mp4' });
        form.append('sentences', typeof sentences === 'string' ? sentences : JSON.stringify(sentences));

        console.log(`--- Proxying Premium Dub to Python Service ---`);

        // 4. Gọi Python Service
        const pythonResponse = await axios.post(
            `${process.env.SERVICE_ADDRESS}/api/premium-dub`,
            form,
            {
                headers: { ...form.getHeaders() },
                responseType: 'arraybuffer',
                maxContentLength: Infinity,
                maxBodyLength: Infinity,
                timeout: 600000
            }
        );

        // --- BẮT ĐẦU CẬP NHẬT THỐNG KÊ (LOGIC MỚI) ---
        const videoSize = pythonResponse.data.byteLength; // Tính dung lượng file nhận về (bytes)

        await ApiUse.findOneAndUpdate(
            { userId: currentUser._id },
            {
                $inc: {
                    // Cập nhật phần premiumdub
                    "premiumdub.callCount": 1,
                    "premiumdub.totalDuration": videoDuration,
                    "premiumdub.totalSize": videoSize,
                    // Cập nhật phần tổng hợp (summary)
                    "summary.totalCalls": 1,
                    "summary.totalDuration": videoDuration,
                    "summary.totalSize": videoSize
                }
            },
            { upsert: true, new: true }
        );
        // --- KẾT THÚC CẬP NHẬT THỐNG KÊ ---

        // 5. Trả Video trực tiếp cho trình duyệt
        res.setHeader("Content-Type", "video/mp4");
        res.setHeader("X-Remaining-Tokens", currentUser.token.toString());

        return res.send(pythonResponse.data);

    }catch (error) {
        // Hoàn tiền nếu lỗi xảy ra giữa chừng
        if (currentUser && tokensDeducted > 0) {
            currentUser.token += tokensDeducted;
            await currentUser.save();
        }

        console.error("PREMIUM DUB PROXY ERROR:", error.message);

        // Nếu Python trả về lỗi JSON, cố gắng parse để báo lỗi cụ thể
        if (error.response && error.response.data) {
            try {
                const detailedError = JSON.parse(Buffer.from(error.response.data).toString());
                return res.status(error.response.status).json(detailedError);
            } catch (e) {
                return res.status(500).json({ message: "Lỗi từ server xử lý video" });
            }
        }

        res.status(500).json({ message: "Lỗi hệ thống khi lồng tiếng" });
    }
});
export default router;