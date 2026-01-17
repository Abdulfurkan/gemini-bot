# Gemini Image Generator Bot - Chrome Extension

## 📦 Installation Instructions

1. **Open Chrome Extensions Page**
   - Navigate to `chrome://extensions/`
   - Enable "Developer mode" (toggle in top right)

2. **Load Extension**
   - Click "Load unpacked"
   - Select the `/Users/ahad/Documents/imag-gen` folder

3. **Pin Extension**
   - Click the puzzle icon in Chrome toolbar
   - Pin "Gemini Image Generator Bot"

## 🚀 How to Use

### Step 1: Select Images
- Click **"Choose Folder"** to select a folder containing product images
- OR click **"Choose Images"** to select individual image files
- You'll see a count of selected images

### Step 2: Enter 5 Prompts
Fill in all 5 prompt fields with your different angle descriptions, for example:
1. "Ultra-realistic front view with dramatic lighting"
2. "Side profile angle showing intricate details"
3. "Top-down perspective with shadows"
4. "45-degree angle showcase view"
5. "Close-up macro shot highlighting textures"

### Step 3: Start Generation
- Click **"Start Generation"**
- The bot will:
  - Open 5 Gemini tabs (one per prompt)
  - Select Fast mode automatically
  - Process each product image
  - Generate 5 variations per image
  - Download all generated images
  - Use "New chat" between products to avoid detection

### Step 4: Monitor Progress
- Watch the **Progress Console** for live updates
- Downloads will be saved to your default Chrome downloads folder
- Filenames: `{original_name}_prompt{1-5}.jpg`

## ⚙️ Features

✅ Batch process multiple images  
✅ 5 custom prompts per image  
✅ Auto-detects image generation completion  
✅ Auto-downloads with organized naming  
✅ Avoids bot detection with tab reuse  
✅ Handles consent dialogs automatically  
✅ Real-time progress logging  

## 🛑 Stop Bot
- Click "Stop" button anytime to halt processing
- Tabs will remain open for manual use

## 📁 Project Files

- `manifest.json` - Extension configuration
- `popup.html/css/js` - User interface
- `background.js` - Tab management & coordination
- `content.js` - Gemini page automation
- `README.md` - This file

## 🔧 Troubleshooting

**Issue: Images not pasting**
- Make sure you're using image files (JPG, PNG, etc.)
- Check Chrome clipboard permissions

**Issue: Generation not detected**
- Gemini page structure may have changed
- Check browser console for errors

**Issue: Downloads not working**
- Check Chrome download permissions
- Ensure downloads aren't blocked

## 📝 Notes

- The bot opens 5 tabs initially and reuses them
- Each product generates 5 images (one per prompt)
- Generation time varies based on Gemini server load
- Fast mode is auto-selected for quicker generations

---

**Enjoy automated image generation! 🎨**
