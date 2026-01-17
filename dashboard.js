// UI Elements
const selectFolderBtn = document.getElementById('selectFolderBtn');
const selectImagesBtn = document.getElementById('selectImagesBtn');
const folderInput = document.getElementById('folderInput');
const filesInput = document.getElementById('filesInput');
const imageCount = document.getElementById('imageCount');
const startBtn = document.getElementById('startBtn');
const stopBtn = document.getElementById('stopBtn');
const consoleDiv = document.getElementById('console');
const statusDiv = document.getElementById('status');
const promptsContainer = document.getElementById('promptsContainer');
const addPromptBtn = document.getElementById('addPromptBtn');

// State
let selectedImages = [];
let isRunning = false;

let promptInputs = []

function syncPromptInputs() {
  promptInputs = Array.from(
    document.querySelectorAll(".prompt-input")
  );
}

// ---------- helpers ----------
function getAllPromptGroups() {
  return Array.from(promptsContainer.querySelectorAll(".prompt-group"));
}

function validateMinOnePrompt() {
  const count = getAllPromptGroups().length;
  if (count < 1) {
    alert("At least one prompt is required");
    return false;
  }
  return true;
}

// ---------- create remove button ----------
function createRemoveButton(wrapper) {
  const removeBtn = document.createElement("button");
  removeBtn.textContent = "❌ Remove";
  removeBtn.className = "btn btn-danger";
  removeBtn.style.marginTop = "6px";

  removeBtn.addEventListener("click", () => {
    if (getAllPromptGroups().length <= 1) {
      alert("At least one prompt is required");
      return;
    }
    wrapper.remove();
    validateInputs();
  });

  return removeBtn;
}

// ---------- initialize existing prompts ----------
function initExistingPrompts() {
  const groups = getAllPromptGroups();

  groups.forEach(wrapper => {
    // Prevent double-add
    if (wrapper.querySelector(".btn-danger")) return;

    const removeBtn = createRemoveButton(wrapper);
    wrapper.appendChild(removeBtn);

    const textarea = wrapper.querySelector("textarea");
    textarea.addEventListener("input", validateInputs);
  });
}

// ---------- add new prompt ----------
function addPrompt() {
  const wrapper = document.createElement("div");
  wrapper.className = "prompt-group";

  wrapper.innerHTML = `
    <label>Prompt :</label>
    <textarea
      class="prompt-input"
      placeholder="Enter prompt..."
    ></textarea>
  `;

  const textarea = wrapper.querySelector("textarea");
  textarea.addEventListener("input", validateInputs);

  const removeBtn = createRemoveButton(wrapper);
  wrapper.appendChild(removeBtn);

  promptsContainer.appendChild(wrapper);
  validateInputs();
}

// ---------- events ----------
addPromptBtn.addEventListener("click", addPrompt);

// ---------- init ----------
initExistingPrompts();


// Event Listeners
selectFolderBtn.addEventListener('click', () => folderInput.click());
selectImagesBtn.addEventListener('click', () => filesInput.click());

folderInput.addEventListener('change', handleImageSelection);
filesInput.addEventListener('change', handleImageSelection);

startBtn.addEventListener('click', startGeneration);
stopBtn.addEventListener('click', stopGeneration);

// Check validation on prompt input
syncPromptInputs()
promptInputs.forEach(input => {
  input.addEventListener('input', validateInputs);
});

// Handle Image Selection
async function handleImageSelection(event) {
  const files = Array.from(event.target.files);

  // Filter for image files only
  selectedImages = files.filter(file => file.type.startsWith('image/'));

  if (selectedImages.length > 0) {
    imageCount.textContent = `✅ ${selectedImages.length} image(s) selected`;
    imageCount.style.background = '#d4edda';
    imageCount.style.color = '#155724';

    // Convert files to base64 for storage
    const imagesData = await Promise.all(
      selectedImages.map(file => fileToBase64(file))
    );

    // Store in chrome.storage
    chrome.storage.local.set({ images: imagesData });

    logToConsole(`Loaded ${selectedImages.length} images`, 'success');
  } else {
    imageCount.textContent = '❌ No valid images found';
    imageCount.style.background = '#f8d7da';
    imageCount.style.color = '#721c24';
  }

  validateInputs();
}

// Convert File to Base64
function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({
      name: file.name,
      data: reader.result,
      type: file.type
    });
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// Validate Inputs
function validateInputs() {
  const hasImages = selectedImages.length > 0;
  syncPromptInputs()
  const hasPrompts = promptInputs.every(input => input.value.trim() !== '') && promptInputs.length > 0;

  startBtn.disabled = !(hasImages && hasPrompts);
}

// Start Generation
async function startGeneration() {
  if (isRunning) return;

  isRunning = true;
  startBtn.style.display = 'none';
  stopBtn.style.display = 'block';
  statusDiv.textContent = '🚀 Starting generation...';
  statusDiv.classList.add('active');

  logToConsole('='.repeat(50), 'info');
  logToConsole('🚀 STARTING GEMINI IMAGE GENERATION BOT', 'success');
  logToConsole('='.repeat(50), 'info');

  // Get prompts
  const prompts = promptInputs.map(input => input.value.trim());

  // Store prompts in chrome.storage
  await chrome.storage.local.set({ prompts });

  logToConsole(`📝 Loaded ${prompts.length} prompts`, 'info');
  logToConsole(`🖼️  Processing ${selectedImages.length} images`, 'info');

  // Send message to background script to start
  chrome.runtime.sendMessage({
    action: 'START_GENERATION',
    data: {
      imageCount: selectedImages.length,
      prompts: prompts
    }
  });
}

// Stop Generation
function stopGeneration() {
  isRunning = false;
  startBtn.style.display = 'block';
  stopBtn.style.display = 'none';
  statusDiv.textContent = '';
  statusDiv.classList.remove('active');

  logToConsole('⏹️  Generation stopped by user', 'warning');

  chrome.runtime.sendMessage({ action: 'STOP_GENERATION' });
}

// Log to Console
function logToConsole(message, type = 'info') {
  const timestamp = new Date().toLocaleTimeString();
  const logEntry = document.createElement('div');
  logEntry.className = `log-${type}`;
  logEntry.innerHTML = `<span class="log-timestamp">[${timestamp}]</span> ${message}`;
  consoleDiv.appendChild(logEntry);
  consoleDiv.scrollTop = consoleDiv.scrollHeight;
}

// Listen for messages from background script
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'LOG') {
    logToConsole(message.text, message.type || 'info');
  }

  if (message.action === 'STATUS') {
    statusDiv.textContent = message.text;
  }

  if (message.action === 'COMPLETE') {
    isRunning = false;
    startBtn.style.display = 'block';
    stopBtn.style.display = 'none';
    statusDiv.textContent = '✅ Generation complete!';
    logToConsole('='.repeat(50), 'info');
    logToConsole('✅ ALL IMAGES GENERATED SUCCESSFULLY!', 'success');
    logToConsole('='.repeat(50), 'info');
  }

  if (message.action === 'ERROR') {
    isRunning = false;
    startBtn.style.display = 'block';
    stopBtn.style.display = 'none';
    statusDiv.textContent = '❌ Error occurred';
    statusDiv.style.background = '#f8d7da';
    logToConsole(`❌ ERROR: ${message.text}`, 'error');
  }
});

// Initialize
logToConsole('✨ Gemini Image Generator Bot Ready', 'success');
logToConsole('📌 Step 1: Select images (folder or files)', 'info');
logToConsole('📌 Step 2: Enter all prompts for different angles', 'info');
logToConsole('📌 Step 3: Click Start Generation', 'info');


// more complicated for dynamic input will do in future -----

// // Load saved prompts from storage on page load
// chrome.storage.local.get(['savedPrompts'], (result) => {
//   if (result.savedPrompts && result.savedPrompts.length === 5) {
//     result.savedPrompts.forEach((prompt, index) => {
//       if (prompt) {
//         promptInputs[index].value = prompt;
//       }
//     });
//     validateInputs();
//     logToConsole('✓ Loaded saved prompts', 'info');
//   } else {
//     // Validate default prompts
//     validateInputs();
//   }
// });

// // Save prompts to storage when they change
// promptInputs.forEach((input, index) => {
//   input.addEventListener('blur', () => {
//     const prompts = promptInputs.map(inp => inp.value.trim());
//     chrome.storage.local.set({ savedPrompts: prompts });
//   });
// });
