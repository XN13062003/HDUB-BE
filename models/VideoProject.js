import mongoose from "mongoose";

const videoProjectSchema = new mongoose.Schema(
    {
        title: {
            type: String,
            required: true,
            trim: true,
        },

        videoPath: {
            type: String,
            required: true, // đường dẫn video gốc
        },

        owner: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },

    },
    {
        timestamps: true, // createdAt, updatedAt
    }
);

export default mongoose.model("VideoProject", videoProjectSchema);
