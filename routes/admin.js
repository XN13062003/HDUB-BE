import express from "express";
import User from "../models/User.js";
import Account from "../models/Account.js";
import ApiUse from "../models/API-use.js";
import { verifyToken, verifyAdmin } from "./user.js";

const router = express.Router();

/* ============================================
   🔐 Middleware: bắt buộc admin mới được gọi các API này
============================================ */
router.use(verifyToken, verifyAdmin);

/* ============================================
   📌 GET /api/admin/users
   → Chỉ lấy danh sách khách hàng (Loại bỏ Admin)
============================================ */
router.get("/users", async (req, res) => {
    try {
        // Chỉ tìm những user có role khác 'admin'
        const users = await User.find({ role: { $ne: "admin" } })
            .populate("accountId", "email username")
            .select("fullname role lastLogin token");

        const userIds = users.map(u => u._id);

        // Lấy usage tương ứng của các khách hàng này
        const usages = await ApiUse.find({ userId: { $in: userIds } });

        const usageMap = {};
        usages.forEach(u => {
            usageMap[u.userId.toString()] = u;
        });

        const result = users.map(user => ({
            id: user._id,
            fullname: user.fullname,
            role: user.role,
            token: user.token,
            lastLogin: user.lastLogin,
            usage: usageMap[user._id.toString()] || null
        }));

        res.json({
            message: "Lấy danh sách khách hàng thành công",
            total: result.length,
            users: result
        });
    } catch (err) {
        console.error("Admin get users lỗi:", err);
        res.status(500).json({ message: "Lỗi server" });
    }
});

/* ============================================
   📌 GET /api/admin/usage/summary
   → Dashboard tổng (Chỉ tính dữ liệu của khách hàng)
============================================ */
router.get("/usage/summary", async (req, res) => {
    try {
        // 1. Lấy danh sách ID của các Admin để loại trừ
        const admins = await User.find({ role: "admin" }).select("_id");
        const adminIds = admins.map(a => a._id);

        // 2. Aggregate nhưng loại bỏ các userId thuộc adminIds
        const result = await ApiUse.aggregate([
            {
                $match: {
                    userId: { $nin: adminIds }
                }
            },
            {
                $group: {
                    _id: null,
                    totalTTS: { $sum: "$tts.callCount" },
                    totalSTT: { $sum: "$stt.callCount" },
                    totalQuickDub: { $sum: "$quickdub.callCount" },
                    totalPremiumDub: { $sum: "$premiumdub.callCount" },
                    totalDuration: {
                        $sum: {
                            $add: [
                                { $ifNull: ["$stt.totalDuration", 0] },
                                { $ifNull: ["$quickdub.totalDuration", 0] },
                                { $ifNull: ["$premiumdub.totalDuration", 0] }
                            ]
                        }
                    },
                    totalSize: {
                        $sum: {
                            $add: [
                                { $ifNull: ["$stt.totalSize", 0] },
                                { $ifNull: ["$quickdub.totalSize", 0] },
                                { $ifNull: ["$premiumdub.totalSize", 0] }
                            ]
                        }
                    }
                }
            }
        ]);

        res.json(result[0] || {
            totalTTS: 0,
            totalSTT: 0,
            totalQuickDub: 0,
            totalPremiumDub: 0,
            totalDuration: 0,
            totalSize: 0
        });
    } catch (err) {
        console.error("Admin usage summary lỗi:", err);
        res.status(500).json({ message: "Lỗi server" });
    }
});

/* ============================================
   📌 PUT /api/admin/user/:id/role
============================================ */
router.put("/user/:id/role", async (req, res) => {
    try {
        const userId = req.params.id;
        const { role } = req.body;

        const allowedRoles = ["user", "premium", "prohibited"];
        if (!allowedRoles.includes(role)) {
            return res.status(400).json({ message: "Role không hợp lệ" });
        }

        const user = await User.findOne({ _id: userId, role: { $ne: "admin" } });
        if (!user) {
            return res.status(404).json({ message: "Không tìm thấy khách hàng hoặc không thể sửa Admin" });
        }

        user.role = role;
        await user.save();

        res.json({ message: "Cập nhật role thành công", user: { id: user._id, role: user.role } });
    } catch (err) {
        res.status(500).json({ message: "Lỗi server" });
    }
});

/* ============================================
   📌 POST /api/admin/user/:id/add-token
============================================ */
router.post("/user/:id/add-token", async (req, res) => {
    try {
        const { amount } = req.body;
        const userId = req.params.id;

        if (!Number.isInteger(amount)) return res.status(400).json({ message: "Số lượng không hợp lệ" });

        // Chỉ cho phép nạp token cho khách hàng, không nạp cho admin khác
        const user = await User.findOneAndUpdate(
            { _id: userId, role: { $ne: "admin" } },
            { $inc: { token: amount } },
            { new: true }
        );

        if (!user) return res.status(404).json({ message: "Khách hàng không tồn tại" });

        res.json({ message: "Cập nhật token thành công", token: user.token });
    } catch (err) {
        res.status(500).json({ message: "Lỗi server" });
    }
});

/* ============================================
   📌 GET /api/admin/user/:id/usage
============================================ */
router.get("/user/:id/usage", async (req, res) => {
    try {
        const userId = req.params.id;
        const user = await User.findOne({ _id: userId, role: { $ne: "admin" } }).select("fullname role");

        if (!user) return res.status(404).json({ message: "Không tìm thấy khách hàng" });

        const usage = await ApiUse.findOne({ userId });
        res.json({ user, usage });
    } catch (err) {
        res.status(500).json({ message: "Lỗi server" });
    }
});

/* ============================================
   📌 POST /api/admin/user/:id/reset-usage
============================================ */
router.post("/user/:id/reset-usage", async (req, res) => {
    try {
        const userId = req.params.id;
        // Kiểm tra xem có phải khách hàng không trước khi reset
        const user = await User.findOne({ _id: userId, role: { $ne: "admin" } });
        if (!user) return res.status(404).json({ message: "Không tìm thấy khách hàng" });

        await ApiUse.findOneAndUpdate(
            { userId },
            {
                tts: { callCount: 0 },
                stt: { callCount: 0, totalDuration: 0, totalSize: 0 },
                quickdub: { callCount: 0, totalDuration: 0, totalSize: 0 },
                premiumdub: { callCount: 0, totalDuration: 0, totalSize: 0 },
                summary: { totalCalls: 0, totalDuration: 0, totalSize: 0 }
            },
            { upsert: true }
        );
        res.json({ message: "Reset usage thành công" });
    } catch (err) {
        res.status(500).json({ message: "Lỗi server" });
    }
});

export default router;