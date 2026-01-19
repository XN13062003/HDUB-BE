import mongoose from "mongoose";

const OTPCodeSchema = new mongoose.Schema({
    accountId: { type: mongoose.Schema.Types.ObjectId, ref: "Account", required: true },
    code: { type: String, required: true },
    expireAt: { type: Date, required: true }
});

export default mongoose.model("OTPCode", OTPCodeSchema);
