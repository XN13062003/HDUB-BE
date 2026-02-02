import express from "express";
import moment from "moment";
import { VNPay, ProductCode, VnpLocale, dateFormat } from "vnpay";
import User from "../models/User.js";
import { verifyToken } from "./user.js"; // Đảm bảo đúng đường dẫn file chứa middleware

const router = express.Router();

/**
 * ==============================
 * 1. TẠO URL THANH TOÁN (Dùng AccessToken)
 * ==============================
 */
router.post("/create_payment_url", verifyToken, async (req, res) => {
    try {
        const { amount } = req.body;

        if (!amount) {
            return res.status(400).json({ message: "Thiếu số tiền nạp" });
        }

        // Lấy thông tin user từ DB dựa trên token (req.user.id)
        const user = await User.findOne({ accountId: req.user.id });
        if (!user) {
            return res.status(404).json({ message: "Người dùng không tồn tại" });
        }

        const vnpay = new VNPay({
            tmnCode: process.env.VNP_TMN_CODE,
            secureSecret: process.env.VNP_HASH_SECRET,
            vnpayHost: "https://sandbox.vnpayment.vn",
            testMode: true,
            hashAlgorithm: "SHA512",
        });

        const txnRef = moment().format("HHmmss");

        // Gắn ID thật của user vào OrderInfo
        const paymentUrl = await vnpay.buildPaymentUrl({
            vnp_Amount: Number(amount),
            vnp_IpAddr: getClientIp(req),
            vnp_TxnRef: txnRef,
            vnp_OrderInfo: `Nap_token_user_${user._id}`, // <--- UserId thực tế
            vnp_OrderType: ProductCode.Other,
            vnp_ReturnUrl: process.env.VNP_RETURN_URL,
            vnp_Locale: VnpLocale.VN,
            vnp_CreateDate: dateFormat(new Date()),
        });

        return res.json({ url: paymentUrl });

    } catch (err) {
        console.error("❌ CREATE PAYMENT ERROR:", err);
        return res.status(500).json({ message: "Lỗi tạo link thanh toán" });
    }
});

/**
 * ==============================
 * 2. XỬ LÝ KẾT QUẢ VNPAY (RETURN & IPN)
 * ==============================
 */
router.get("/vnpay_return", async (req, res) => {
    try {
        const vnpay = new VNPay({
            tmnCode: process.env.VNP_TMN_CODE,
            secureSecret: process.env.VNP_HASH_SECRET,
            vnpayHost: "https://sandbox.vnpayment.vn",
            hashAlgorithm: "SHA256",
        });

        // Xác thực chữ ký từ VNPay gửi về
        const verify = vnpay.verifyReturnUrl(req.query);
        if (!verify.isSuccess) {
            return res.status(400).send("Chữ ký không hợp lệ");
        }

        const responseCode = req.query.vnp_ResponseCode;
        const orderInfo = req.query.vnp_OrderInfo;
        const amountVnd = Number(req.query.vnp_Amount) / 100;

        // Tách lấy ID người dùng từ chuỗi info
        const userId = orderInfo.split("_").pop();

        if (responseCode === "00") {
            // Thanh toán thành công -> Cộng tiền
            if (userId && userId.length === 24) {
                const tokensToAdd = amountVnd / 200; // Tỉ lệ 100đ = 1 token

                const user = await User.findById(userId);
                if (user) {
                    user.token = (user.token || 0) + tokensToAdd;

                    if (amountVnd >= 50 && user.role !== "admin") {
                        user.role = "premium";
                    }
                    await user.save();
                    console.log(`✅ SUCCESS: User ${userId} đã nhận ${tokensToAdd} token`);
                }
            }

            // Redirect về trang Frontend thành công
            return res.redirect(`http://localhost:3000/`);
        } else {
            // Thất bại hoặc hủy
            return res.redirect(`http://localhost:3000/`);
        }

    } catch (err) {
        console.error("❌ RETURN/IPN ERROR:", err);
        return res.status(500).send("Internal Server Error");
    }
});

/**
 * ==============================
 * HELPER: LẤY IP NGƯỜI DÙNG
 * ==============================
 */
function getClientIp(req) {
    let ip =
        req.headers["x-forwarded-for"]?.split(",")[0] ||
        req.socket.remoteAddress ||
        "127.0.0.1";

    if (ip === "::1" || ip.includes("::")) {
        ip = "127.0.0.1";
    }
    return ip;
}

export default router;