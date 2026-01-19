import mongoose from "mongoose";

const sentenceSchema = new mongoose.Schema(
    {
        videoProject: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "VideoProject",
            required: true,
        },

        startTime: {
            type: Number,
            required: true, // giây
        },

        endTime: {
            type: Number,
            required: true, // giây
        },

        model: {
            type: String,
            required: true,
        },

        Text: {
            type: String,
            default: "",
        },

    },
    {
        timestamps: true,
    }
);

sentenceSchema.index({ videoProject: 1, order: 1 });

export default mongoose.model("Sentence", sentenceSchema);
