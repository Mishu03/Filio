const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const Image = require('../models/Image');
const Folder = require('../models/Folder');
const { protect } = require('../middleware/auth');

// Multer storage config
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = path.join(__dirname, '..', 'uploads');
    if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${uuidv4()}${ext}`);
  }
});

const fileFilter = (req, file, cb) => {
  const allowed = /jpeg|jpg|png|gif|webp|svg|bmp|tiff/;
  const ext = allowed.test(path.extname(file.originalname).toLowerCase());
  const mime = allowed.test(file.mimetype) || file.mimetype.startsWith('image/');
  if (ext || mime) {
    cb(null, true);
  } else {
    cb(new Error('Only image files are allowed'), false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB
});

// @GET /api/images?folderId=xxx - Get images in a folder
router.get('/', protect, async (req, res) => {
  try {
    const { folderId } = req.query;
    if (!folderId) {
      return res.status(400).json({ success: false, message: 'folderId is required' });
    }

    // Verify folder belongs to user
    const folder = await Folder.findOne({ _id: folderId, owner: req.user._id });
    if (!folder) {
      return res.status(404).json({ success: false, message: 'Folder not found' });
    }

    const images = await Image.find({ folder: folderId, owner: req.user._id }).sort({ createdAt: -1 });
    res.json({ success: true, images });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// @POST /api/images - Upload an image
router.post('/', protect, upload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Image file is required' });
    }

    const { name, folderId } = req.body;
    if (!name || !name.trim()) {
      // Clean up uploaded file
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ success: false, message: 'Image name is required' });
    }

    if (!folderId) {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ success: false, message: 'folderId is required' });
    }

    // Verify folder belongs to user
    const folder = await Folder.findOne({ _id: folderId, owner: req.user._id });
    if (!folder) {
      fs.unlinkSync(req.file.path);
      return res.status(404).json({ success: false, message: 'Folder not found' });
    }

    const baseUrl = process.env.BASE_URL || `http://localhost:${process.env.PORT || 5000}`;
    const url = `${baseUrl}/uploads/${req.file.filename}`;

    const image = await Image.create({
      name: name.trim(),
      filename: req.file.filename,
      originalName: req.file.originalname,
      mimetype: req.file.mimetype,
      size: req.file.size,
      url,
      folder: folderId,
      owner: req.user._id
    });

    res.status(201).json({ success: true, message: 'Image uploaded', image });
  } catch (err) {
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// @DELETE /api/images/:id - Delete an image
router.delete('/:id', protect, async (req, res) => {
  try {
    const image = await Image.findOne({ _id: req.params.id, owner: req.user._id });
    if (!image) {
      return res.status(404).json({ success: false, message: 'Image not found' });
    }

    // Delete file from disk
    const filePath = path.join(__dirname, '..', 'uploads', image.filename);
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);

    await Image.deleteOne({ _id: image._id });
    res.json({ success: true, message: 'Image deleted' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// @PUT /api/images/:id - Rename an image
router.put('/:id', protect, async (req, res) => {
  try {
    const { name } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, message: 'Image name is required' });
    }

    const image = await Image.findOneAndUpdate(
      { _id: req.params.id, owner: req.user._id },
      { name: name.trim() },
      { new: true }
    );

    if (!image) {
      return res.status(404).json({ success: false, message: 'Image not found' });
    }

    res.json({ success: true, message: 'Image renamed', image });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

module.exports = router;
