import express from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import Account from "../models/Account.js";
import User from "../models/User.js";
import { generateAccessToken, generateRefreshToken } from "../utils/generateToken.js";

const router = express.Router();

/* ===============================
   🔹 ĐĂNG KÝ NGƯỜI DÙNG
================================ */
router.post("/register", async (req, res) => {
    try {
        const { username, password, email, fullname, phoneNumber, dateOfBirth } = req.body;

        if (!username || !password || !email) {
            return res.status(400).json({ message: "Thiếu thông tin bắt buộc" });
        }

        const existing = await Account.findOne({ $or: [{ username }, { email }] });
        if (existing) {
            return res.status(400).json({ message: "Username hoặc email đã tồn tại" });
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        const account = await Account.create({ username, password: hashedPassword, email });

        const user = await User.create({
            accountId: account._id,
            fullname,
            phoneNumber,
            dateOfBirth,
            role: "user"
        });

        res.status(201).json({
            message: "Đăng ký thành công",
            user: {
                id: user._id,
                fullname: user.fullname,
                phoneNumber: user.phoneNumber,
                dateOfBirth: user.dateOfBirth,
                role: user.role
            }
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

/* ===============================
   🔹 ĐĂNG NHẬP
================================ */
router.post("/login", async (req, res) => {
    try {
        const { username, password } = req.body;

        const account = await Account.findOne({ username });
        if (!account)
            return res.status(400).json({ message: "Sai tài khoản hoặc mật khẩu" });

        const isMatch = await bcrypt.compare(password, account.password);
        if (!isMatch)
            return res.status(400).json({ message: "Sai tài khoản hoặc mật khẩu" });

        const user = await User.findOne({ accountId: account._id });
        if (!user)
            return res.status(404).json({ message: "Không tìm thấy người dùng" });

        // 🚫 Tài khoản bị khóa
        if (user.role === "prohibited") {
            return res.status(403).json({
                message: "Tài khoản của bạn đã bị khóa"
            });
        }

        // ✅ Tạo access token + refresh token
        const accessToken = generateAccessToken({
            id: account._id,
            role: user.role
        });
        const refreshToken = generateRefreshToken({
            id: account._id
        });

        res.cookie("refreshToken", refreshToken, {
            httpOnly: true,
            secure: false, // true nếu HTTPS
            sameSite: "lax",
            maxAge: 7 * 24 * 60 * 60 * 1000
        });

        res.json({
            message: "Đăng nhập thành công",
            accessToken,
            role: user.role
        });

    } catch (err) {
        console.error("Login error:", err);
        res.status(500).json({ message: "Lỗi server" });
    }
});


/* ===============================
   🔹 LẤY ACCESS TOKEN MỚI (refresh token)
================================ */
router.post("/refresh-token", (req, res) => {
    const token = req.cookies.refreshToken;
    if (!token) return res.status(401).json({ message: "Không có refresh token" });

    jwt.verify(token, process.env.JWT_REFRESH_SECRET, (err, decoded) => {
        if (err) return res.status(403).json({ message: "Refresh token không hợp lệ" });

        const newAccessToken = generateAccessToken({ id: decoded.id });
        res.json({ accessToken: newAccessToken });
    });
});

/* ===============================
   🔹 TẠO ADMIN (chỉ dùng secret)
================================ */
router.post("/create-admin", async (req, res) => {
    try {
        const { secret, username, password, email, fullname, phoneNumber } = req.body;

        if (secret !== process.env.ADMIN_SECRET) {
            return res.status(403).json({ message: "Không có quyền tạo admin" });
        }

        if (!username || !password || !email) {
            return res.status(400).json({ message: "Thiếu thông tin admin" });
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        const account = await Account.create({ username, password: hashedPassword, email });

        const admin = await User.create({
            accountId: account._id,
            fullname,
            phoneNumber,
            role: "admin"
        });

        res.json({
            message: "Tạo admin thành công",
            admin: {
                id: admin._id,
                fullname: admin.fullname,
                phoneNumber: admin.phoneNumber,
                role: admin.role
            }
        });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

export default router;
