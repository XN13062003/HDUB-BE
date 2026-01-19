import nodemailer from "nodemailer";

export async function sendOTP(email, code) {
    const transporter = nodemailer.createTransport({
        service: "Gmail", // có thể thay SMTP khác
        auth: {
            user: process.env.EMAIL_USER,
            pass: process.env.EMAIL_PASS,
        },
    });

    const mailOptions = {
        from: process.env.EMAIL_USER,
        to: email,
        subject: "Mã OTP đổi mật khẩu",
        text: `Mã OTP của bạn là: ${code} (hết hạn 10 phút)`
    };

    await transporter.sendMail(mailOptions);
}
