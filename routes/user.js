import express from "express";
import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";
import User from "../models/User.js";
import Account from "../models/Account.js";
import OTPCode from "../models/OTPCode.js";
import { sendOTP } from "../utils/sendEmail.js";
import crypto from "crypto";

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

/* ============================================
   📌 Test route
============================================ */
router.get("/test", (req, res) => {
    res.json({ message: "User route hoạt động!" });
});

export default router;
