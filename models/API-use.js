import mongoose from "mongoose";

const { Schema } = mongoose;

const ApiUseSchema = new Schema(
    {
        userId: {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },

        /* =====================
           TTS – chỉ đếm lượt gọi
        ===================== */
        tts: {
            callCount: { type: Number, default: 0 }
        },

        /* =====================
           STT
        ===================== */
        stt: {
            callCount: { type: Number, default: 0 },
            totalDuration: { type: Number, default: 0 }, // giây
            totalSize: { type: Number, default: 0 } // bytes
        },

        /* =====================
           QUICK DUB
        ===================== */
        quickdub: {
            callCount: { type: Number, default: 0 },
            totalDuration: { type: Number, default: 0 },
            totalSize: { type: Number, default: 0 }
        },

        /* =====================
           PREMIUM DUB
        ===================== */
        premiumdub: {
            callCount: { type: Number, default: 0 },
            totalDuration: { type: Number, default: 0 },
            totalSize: { type: Number, default: 0 }
        },

        /* =====================
           Tổng hợp (optional)
        ===================== */
        summary: {
            totalCalls: { type: Number, default: 0 },
            totalDuration: { type: Number, default: 0 },
            totalSize: { type: Number, default: 0 }
        }
    },
    {
        timestamps: true
    }
);

/* 1 user = 1 bản ghi thống kê */
ApiUseSchema.index({ userId: 1 }, { unique: true });

const ApiUse = mongoose.models.ApiUse || mongoose.model("ApiUse", ApiUseSchema);
export default ApiUse;