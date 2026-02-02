import express from "express";
import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";
import User from "../models/User.js";
import Account from "../models/Account.js";
import OTPCode from "../models/OTPCode.js";
import { sendOTP } from "../utils/sendEmail.js";
import crypto from "crypto";
import multer from "multer";
import axios from "axios";

const router = express.Router();

/* ============================================
   🔐 Middleware kiểm tra JWT (access token)
============================================ */
export function verifyToken(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({ message: "Không có token" });
    }

    const token = authHeader.split(" ")[1];

    try {
        const decoded = jwt.verify(token, process.env.JWT_ACCESS_SECRET);
        req.user = decoded; // chứa id và role
        next();
    } catch (err) {
        return res.status(401).json({ message: "Token không hợp lệ" });
    }
}

export async function verifyPremium(req, res, next) {
    try {
        if (!req.user || !req.user.id) {
            return res.status(401).json({ message: "Chưa xác thực" });
        }

        const user = await User.findOne({ accountId: req.user.id }).select("role");

        if (!user) {
            return res.status(404).json({ message: "User không tồn tại" });
        }

        if (user.role !== "premium") {
            return res.status(403).json({
                message: "Chỉ tài khoản PREMIUM mới được sử dụng chức năng này"
            });
        }

        // gắn user đầy đủ nếu cần dùng sau
        req.currentUser = user;

        next();
    } catch (err) {
        console.error("verifyPremium error:", err);
        res.status(500).json({ message: "Lỗi server" });
    }
}

// API lấy thông tin bản thân
router.get("/information", verifyToken, async (req, res) => {
    try {
        // Dùng req.user.id (hoặc req.user._id) tùy cách bạn tạo token
        const userId = req.user.id;

        const user = await User.findOne({ accountId: userId })
            .populate("accountId", "email username") // lấy thông tin từ Account
            .select("-__v"); // loại bỏ field không cần thiết

        if (!user) {
            return res.status(404).json({ message: "User not found" });
        }

        return res.status(200).json({ data: user });
    } catch (error) {
        console.error(error);
        return res.status(500).json({ message: "Server error" });
    }
});
/* ============================================
   📌 PUT /api/user/update
   → Cập nhật thông tin cá nhân (Họ tên, SĐT, Địa chỉ)
============================================ */
// Route cập nhật thông tin bao gồm avatar
router.put("/update", verifyToken, async (req, res) => {
    try {
        const { fullName, phone, dateOfBirth, avatar } = req.body;

        const user = await User.findOne({ accountId: req.user.id });
        if (!user) return res.status(404).json({ message: "User not found" });

        // Cập nhật các trường (map đúng tên biến trong Model của bạn)
        user.fullname = fullName || user.fullname;
        user.phoneNumber = phone || user.phoneNumber;
        user.dateOfBirth = dateOfBirth || user.dateOfBirth;

        await user.save();
        res.status(200).json({ message: "Updated successfully", data: user });
    } catch (error) {
        res.status(500).json({ message: "Server error" });
    }
});

// 1. Cấu hình Multer lưu vào bộ nhớ tạm (Buffer)
const storage = multer.memoryStorage();
const upload = multer({
    storage: storage,
    limits: { fileSize: 2 * 1024 * 1024 } // Giới hạn 2MB để tránh nặng DB
});

/* ============================================
   📌 POST /api/user/upload-avatar
   → Chuyển ảnh sang Base64 và lưu trực tiếp vào MongoDB
============================================ */
router.post("/upload-avatar", verifyToken, upload.single("file"), async (req, res) => {
    try {
        if (!req.file) return res.status(400).json({ message: "Vui lòng chọn file" });

        // 2. Chuyển Buffer của file sang chuỗi Base64
        const base64Image = `data:${req.file.mimetype};base64,${req.file.buffer.toString("base64")}`;

        // 3. Cập nhật trực tiếp vào trường avatar trong Model User
        const user = await User.findOneAndUpdate(
            { accountId: req.user.id },
            { avatar: base64Image },
            { new: true }
        );

        if (!user) return res.status(404).json({ message: "Không tìm thấy người dùng" });

        res.status(200).json({
            message: "Lưu ảnh vào database thành công",
            avatar: base64Image
        });
    } catch (error) {
        console.error("Upload error:", error);
        res.status(500).json({ message: "Lỗi khi xử lý ảnh" });
    }
});

router.post("/request-otp", verifyToken, async (req, res) => {
    try {
        const account = await Account.findById(req.user.id);
        if (!account) return res.status(404).json({ message: "Account không tồn tại" });

        // Tạo OTP 6 số
        const code = crypto.randomInt(100000, 999999).toString();

        // Lưu OTP vào DB, hết hạn 10 phút
        await OTPCode.create({
            accountId: account._id,
            code,
            expireAt: new Date(Date.now() + 10 * 60 * 1000)
        });

        // Gửi email
        await sendOTP(account.email, code);

        res.json({ message: "OTP đã gửi tới email" });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Lỗi server" });
    }
});
router.post("/change-password-otp", async (req, res) => {
    try {
        const { email, code, newPassword } = req.body;

        const account = await Account.findOne({ email });
        if (!account) return res.status(404).json({ message: "Account không tồn tại" });

        const otpRecord = await OTPCode.findOne({
            accountId: account._id,
            code,
            expireAt: { $gt: new Date() }
        });

        if (!otpRecord) return res.status(400).json({ message: "OTP không hợp lệ hoặc đã hết hạn" });

        // Hash mật khẩu mới
        const hashedPassword = await bcrypt.hash(newPassword, 10);
        account.password = hashedPassword;
        await account.save();

        // Xóa OTP sau khi dùng
        await OTPCode.deleteMany({ accountId: account._id });

        res.json({ message: "Đổi mật khẩu thành công" });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Lỗi server" });
    }
});

/* ============================================
   🔐 Middleware kiểm tra role admin
============================================ */
export function verifyAdmin(req, res, next) {
    if (!req.user || req.user.role !== "admin") {
        return res.status(403).json({ message: "Bạn không có quyền truy cập" });
    }
    next();
}

/* ============================================
   📌 POST /api/user/change-password
   → Đổi mật khẩu (yêu cầu mật khẩu cũ)
============================================ */
router.post("/change-password", verifyToken, async (req, res) => {
    try {
        const { oldPassword, newPassword } = req.body;

        const account = await Account.findById(req.user.id);
        if (!account) return res.status(404).json({ message: "Account không tồn tại" });

        const isMatch = await bcrypt.compare(oldPassword, account.password);
        if (!isMatch) return res.status(400).json({ message: "Mật khẩu cũ không đúng" });

        const hashedPassword = await bcrypt.hash(newPassword, 10);
        account.password = hashedPassword;
        await account.save();

        res.json({ message: "Đổi mật khẩu thành công" });
    } catch (err) {
        console.error("Change password lỗi:", err);
        res.status(500).json({ message: "Lỗi server" });
    }
});

router.post("/similarity", async (req, res) => {
    try {
        const { question, candidates } = req.body;

        const response = await axios.post(
            `${process.env.SERVICE_ADDRESS}/api/chatbot/similarity`,
            { question, candidates },
            {
                headers: { "Content-Type": "application/json" },
                timeout: 15000
            }
        );

        res.json(response.data);
    } catch (err) {
        console.error("❌ Lỗi Chatbot Similarity:", err.message);
        res.status(500).json({
            message: "Lỗi tính toán độ tương đồng Chatbot",
            error: err.response ? err.response.data : err.message
        });
    }
});
/* ============================================
   📌 Test route
============================================ */
router.get("/test", (req, res) => {
    res.json({ message: "User route hoạt động!" });
});

export default router;
