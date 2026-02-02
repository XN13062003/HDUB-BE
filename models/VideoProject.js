import mongoose from "mongoose";

const videoProjectSchema = new mongoose.Schema(
    {
        title: {
            type: String,
            required: true,
            trim: true,
        },

        // Lưu link URL tuyệt đối (https://res.cloudinary.com/...)
        videoPath: {
            type: String,
            required: true,
        },

        // Lưu Public ID của Cloudinary để thực hiện lệnh xóa/chỉnh sửa file trên mây
        cloudinary_id: {
            type: String,
            required: true,
        },

        owner: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },

        // Model giọng nói mặc định cho toàn bộ project
        defaultModel: {
            type: String,
            default: "vi",
        },
    },
    {
        timestamps: true, // Tự động tạo createdAt, updatedAt
    }
);

export default mongoose.model("VideoProject", videoProjectSchema);