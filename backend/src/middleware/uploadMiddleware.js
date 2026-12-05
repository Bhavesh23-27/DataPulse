const multer = require("multer");
const path = require("path");

const ALLOWED_MIME_TYPES = new Set([
    "text/csv",
    "application/csv",
    "text/x-csv",
    "application/x-csv",
    "text/comma-separated-values",
    "text/x-comma-separated-values",
    "application/vnd.ms-excel",
    "text/plain",
    "application/json",
    "text/json",
    "application/octet-stream"
]);

const ALLOWED_EXTENSIONS = new Set([".csv", ".json"]);

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 5 * 1024 * 1024
    },
    fileFilter: (req, file, cb) => {
        const ext = path.extname(file.originalname || "").toLowerCase();
        const mime = String(file.mimetype || "").toLowerCase();

        if (ALLOWED_EXTENSIONS.has(ext) && (!mime || ALLOWED_MIME_TYPES.has(mime))) {
            cb(null, true);
        } else {
            const error = new Error("Only CSV and JSON files are allowed");
            error.status = 400;
            cb(error);
        }
    }
});

module.exports = upload;