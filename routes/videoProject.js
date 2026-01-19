import express from "express";
import fs from "fs";
import path from "path";
import multer from "multer";

import VideoProject from "../models/VideoProject.js";
import Sentence from "../models/Sentence.js";
import { verifyToken, verifyPremium } from "./user.js";

const router = express.Router();

/* ============================================
   🔐 Middleware bắt buộc PREMIUM cho toàn bộ route
============================================ */
router.use(verifyToken, verifyPremium);

/* ============================================
   📦 UPLOAD CONFIG
============================================ */
const UPLOAD_PATH =
    process.env.UPLOAD_PATH || path.join(process.cwd(), "uploads");

// đảm bảo thư mục tồn tại
if (!fs.existsSync(UPLOAD_PATH)) {
    fs.mkdirSync(UPLOAD_PATH, { recursive: true });
}


const storage = multer.diskStorage({
    destination(req, file, cb) {
        cb(null, UPLOAD_PATH);
    },
    filename(req, file, cb) {
        // tên tạm, sẽ rename sau
        const ext = path.extname(file.originalname);
        cb(null, `temp_${Date.now()}${ext}`);
    },
});

const uploadVideo = multer({
    storage,
    limits: { fileSize: 1024 * 1024 * 1024 }, // 1GB
    fileFilter(req, file, cb) {
        if (!file.mimetype.startsWith("video/")) {
            return cb(new Error("Chỉ cho phép upload video"));
        }
        cb(null, true);
    },
});

/* ============================================
   📌 VIDEO PROJECT
============================================ */

// CREATE project + upload video
router.post(
    "/",
    uploadVideo.single("video"),
    async (req, res) => {
        try {
            if (!req.file) {
                return res.status(400).json({ message: "Thiếu file video" });
            }

            const { title } = req.body;

            const project = await VideoProject.create({
                title: title || req.file.originalname,
                owner: req.user.id,
                videoPath: "TEMP",
            });

            const ext = path.extname(req.file.originalname);
            const finalFileName = `${project._id}${ext}`;
            const finalPath = path.join(UPLOAD_PATH, finalFileName);

            fs.renameSync(req.file.path, finalPath);

            project.videoPath = `/uploads/${finalFileName}`;
            await project.save();

            res.status(201).json({ data: project });
        } catch (err) {
            console.error(err);
            res.status(500).json({ message: err.message });
        }
    }
);

// UPDATE project (title, defaultModel)
router.put("/:id", async (req, res) => {
    try {
        const { title, defaultModel } = req.body;

        const project = await VideoProject.findOne({
            _id: req.params.id,
            owner: req.user.id,
        });

        if (!project) {
            return res.status(404).json({ message: "Project không tồn tại" });
        }

        if (title !== undefined) project.title = title;
        if (defaultModel !== undefined) project.defaultModel = defaultModel;

        await project.save();

        res.json({ data: project });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Cập nhật project thất bại" });
    }
});

// GET all projects của user
router.get("/", async (req, res) => {
    try {
        const projects = await VideoProject.find({
            owner: req.user.id,
        }).sort({ createdAt: -1 });

        res.json({ data: projects });
    } catch (err) {
        res.status(500).json({ message: "Lỗi server" });
    }
});

// GET project detail
router.get("/:id", async (req, res) => {
    try {
        const project = await VideoProject.findOne({
            _id: req.params.id,
            owner: req.user.id,
        });

        if (!project) {
            return res.status(404).json({ message: "Project không tồn tại" });
        }

        res.json({ data: project });
    } catch (err) {
        res.status(500).json({ message: "Lỗi server" });
    }
});

// DELETE project + sentences + video file
router.delete("/:id", async (req, res) => {
    try {
        const project = await VideoProject.findOneAndDelete({
            _id: req.params.id,
            owner: req.user.id,
        });

        if (!project) {
            return res.status(404).json({ message: "Project không tồn tại" });
        }

        // 🧹 Xoá sentences
        await Sentence.deleteMany({ videoProject: project._id });

        // 🧹 Xoá file video
        if (project.videoPath) {
            const filePath = path.join(
                UPLOAD_PATH,
                path.basename(project.videoPath)
            );
            if (fs.existsSync(filePath)) {
                fs.unlinkSync(filePath);
            }
        }

        res.json({ message: "Đã xoá project" });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Lỗi server" });
    }
});

/* ============================================
   📌 SENTENCE (GIỮ NGUYÊN)
============================================ */

// CREATE sentence
router.post("/:projectId/sentence", async (req, res) => {
    try {
        const { startTime, endTime, model, Text } = req.body;

        const project = await VideoProject.findOne({
            _id: req.params.projectId,
            owner: req.user.id,
        });

        if (!project) {
            return res.status(404).json({ message: "Project không tồn tại" });
        }

        const sentence = await Sentence.create({
            videoProject: project._id,
            startTime,
            endTime,
            model: model ?? project.defaultModel,
            Text,
        });

        res.status(201).json({ data: sentence });
    } catch (err) {
        res.status(500).json({ message: "Tạo sentence thất bại" });
    }
});

// GET sentences
router.get("/:projectId/sentence", async (req, res) => {
    try {
        const project = await VideoProject.findOne({
            _id: req.params.projectId,
            owner: req.user.id,
        });

        if (!project) {
            return res.status(404).json({ message: "Project không tồn tại" });
        }

        const sentences = await Sentence.find({
            videoProject: project._id,
        }).sort({ startTime: 1 });

        res.json({ data: sentences });
    } catch (err) {
        res.status(500).json({ message: "Lỗi server" });
    }
});

// UPDATE sentence
router.put("/sentence/:id", async (req, res) => {
    try {
        const sentence = await Sentence.findById(req.params.id).populate("videoProject");

        if (!sentence) {
            return res.status(404).json({ message: "Sentence không tồn tại" });
        }

        if (sentence.videoProject.owner.toString() !== req.user.id) {
            return res.status(403).json({ message: "Không có quyền" });
        }

        Object.assign(sentence, req.body);
        await sentence.save();

        res.json({ data: sentence });
    } catch (err) {
        res.status(500).json({ message: "Lỗi server" });
    }
});

// DELETE sentence
router.delete("/sentence/:id", async (req, res) => {
    try {
        const sentence = await Sentence.findById(req.params.id).populate("videoProject");

        if (!sentence) {
            return res.status(404).json({ message: "Sentence không tồn tại" });
        }

        if (sentence.videoProject.owner.toString() !== req.user.id) {
            return res.status(403).json({ message: "Không có quyền" });
        }

        await sentence.deleteOne();
        res.json({ message: "Đã xoá sentence" });
    } catch (err) {
        res.status(500).json({ message: "Lỗi server" });
    }
});

export default router;
