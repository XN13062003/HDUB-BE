import mongoose from "mongoose";

const UserSchema = new mongoose.Schema({
    accountId: { type: mongoose.Schema.Types.ObjectId, ref: "Account", required: true },
    fullname: String,
    phoneNumber: String,
    dateOfBirth: Date,
    role: {
        type: String,
        enum: ["admin", "user", "premium", "prohibited"], // chỉ cho phép 3 giá trị này
        default: "user" // mặc định là "user"
    },
    ttsCallCount: { type: Number, default: 0 },
    sttCallCount: { type: Number, default: 0 },
    lastLogin: Date,
    token: {
        type: Number,
        default: 0
    }
});

export default mongoose.model("User", UserSchema);

