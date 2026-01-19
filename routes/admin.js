import express from "express";
import User from "../models/User.js";
import Account from "../models/Account.js";
import { verifyToken, verifyAdmin } from "./user.js";
// hoặc tách middleware riêng nếu bạn muốn clean hơn

const router = express.Router();

/* ============================================
   🔐 Middleware bắt buộc admin cho toàn bộ route
============================================ */
router.use(verifyToken, verifyAdmin);

/* ============================================
   📌 PUT /api/admin/user/:id/role
   → Cập nhật role của user
============================================ */
router.put("/:id/role", async (req, res) => {
    try {
        const userId = req.params.id;
        const { role } = req.body;

        const allowedRoles = ["user", "premium", "prohibited"];
        if (!allowedRoles.includes(role)) {
            return res.status(400).json({
                message: "Role không hợp lệ"
            });
        }

        const user = await User.findById(userId);
        if (!user) {
            return res.status(404).json({
                message: "User không tồn tại"
            });
        }

        user.role = role;
        await user.save();

        res.json({
            message: "Cập nhật role thành công",
            user: {
                id: user._id,
                role: user.role
            }
        });
    } catch (err) {
        console.error("Admin update role lỗi:", err);
        res.status(500).json({
            message: "Lỗi server"
        });
    }
});

/* ============================================
   📌 (Ví dụ sẵn) GET /api/admin/users
   → Lấy danh sách user (admin)
============================================ */
router.get("/users", async (req, res) => {
    try {
        const users = await User.find()
            .populate("accountId", "email username")
            .select("fullname role ttsCallCount sttCallCount lastLogin");

        res.json({
            total: users.length,
            users
        });
    } catch (err) {
        console.error("Admin get users lỗi:", err);
        res.status(500).json({ message: "Lỗi server" });
    }
});

router.post("/:id/add-token", async (req, res) => {
    try {
        const { amount } = req.body;
        const userId = req.params.id;

        if (!Number.isInteger(amount)) {
            return res.status(400).json({
                message: "Amount phải là số nguyên"
            });
        }

        const user = await User.findByIdAndUpdate(
            userId,
            { $inc: { token: amount } },
            { new: true }
        );

        if (!user) {
            return res.status(404).json({
                message: "User không tồn tại"
            });
        }

        res.json({
            message: "Cộng token thành công",
            token: user.token
        });
    } catch (err) {
        console.error("Add token lỗi:", err);
        res.status(500).json({ message: "Lỗi server" });
    }
});

router.get("/all-user", verifyToken, verifyAdmin, async (req, res) => {
    try {
        const users = await User.find()
            .populate("accountId", "username email")
            .select("fullname phoneNumber dateOfBirth role ttsCallCount sttCallCount lastLogin token");

        res.json({
            message: "Lấy danh sách user thành công",
            total: users.length,
            users
        });
    } catch (err) {
        console.error("Lấy user lỗi:", err);
        res.status(500).json({ message: "Lỗi server" });
    }
});
export default router;
