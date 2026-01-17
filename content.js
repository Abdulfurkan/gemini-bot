// Content Script - Gemini Page Automation

console.log("🤖 Gemini Bot Content Script Loaded");

let isFirstTime = true;
let isProcessing = false;
let retriesForGenerateImage = 0;
let dashboardTabId;

// Selectors
const SELECTORS = {
  textInput: '.ql-editor[contenteditable="true"]',
  textInputAlt: '[aria-label="Enter a prompt here"]',
  sendButton: "button.send-button",
  sendButtonAlt: '[aria-label="Send message"]',
  generatedImage: "generated-image img.loaded",
  downloadButton: '[data-test-id="download-generated-image-button"]',
  newChatButton: '[data-test-id="new-chat-button"]',
  fastModeButton: '[data-test-id="bard-mode-menu-button"]',
  loader: "generated-image .loader",
  agreeButton: 'button:has-text("Agree")', // Consent dialog
  pageLoding: ".loader, .loading, [data-loading='true']",
};

// Listen for messages from background script
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "GENERATE_IMAGE") {
    generateImage(message.data);
  }

  if (message.action === "CHECK_TAB_READY") {
    sendResponse({
      ready: document.readyState === "complete",
      loading: !document.querySelector(SELECTORS.pageLoding),
    });
  }
});

// Main function to generate image
async function generateImage(data) {
  if (isProcessing) {
    log("Already processing, skipping...", "warning");
    return;
  }

  isProcessing = true;

  try {
    log(`Starting generation for Prompt ${data.promptIndex}`, "info");

    // First time setup
    if (isFirstTime) {
      await sleep(3000); // Wait for page load
      await handleModeSelection();
      isFirstTime = false;
    } else {
      // Ensure we are in a clean state before starting
      // await ensureNewChat();
    }

    // Handle consent dialog if it appears
    await handleConsentDialog();

    // Paste image into text field
    await pasteImage(data.image);
    log(`✓ Image pasted for ${data.promptIndex}`, "success");

    // Type prompt
    await typePrompt(data.prompt);
    log(`✓ Prompt typed for ${data.promptIndex}`, "success");

    // Click send button
    await clickSendButton();
    log(`✓ Prompt sent for ${data.promptIndex}`, "success");

    // Wait for image generation
    log(`⏳ Waiting for image generation for ${data.promptIndex}...`, "info");
    const imageElement = await waitForImageGeneration();
    log(`✓ Image generated for ${data.promptIndex}!`, "success");

    // Download image
    await downloadImage(
      data.imageName,
      data.promptIndex,
      imageElement,
      data.imageIndex
    );
    log("⏳ Waiting for downloading.");

    await sleep(5000 * (data.imageIndex + 1));
    log(`✓ Image downloaded for ${data.promptIndex}`, "success");

    // Click new chat for next image
    // await clickNewChat();
    // log(`✓ Ready for next image`, "success");

    // Notify background script
    chrome.runtime.sendMessage({
      action: "TASK_COMPLETE",
      data: {
        promptIndex: data.promptIndex,
        imageIndex: data.imageIndex,
      },
    });
  } catch (error) {
    if (error.retry && retriesForGenerateImage < 2) {
      log(
        "❌ Error: image not generated trying again for prompt: " +
        data.promptIndex,
        "info"
      );
      isProcessing = false;
      // await clickNewChat();
      await generateImage(data);
    } else {
      log(`❌ Error: ${error.message}`, "error");
      chrome.runtime.sendMessage({
        action: "TASK_ERROR",
        error: error.message,
      });
    }
  } finally {
    isProcessing = false;
  }
}

// Mode setup (select Fast mode)
async function handleModeSelection() {
  const [mode, text] =
    retriesForGenerateImage > 0
      ? ["Thinking", "Solves complex problems"]
      : ["Fast", "Answers quickly"];

  try {
    await waitForElement(SELECTORS.fastModeButton, 8000);

    const modeBtn = document.querySelector(SELECTORS.fastModeButton);
    if (!modeBtn) return;

    // If already selected, skip
    if (modeBtn.textContent.includes(mode)) {
      log(`✓ ${mode} mode already active`, "success");
      return;
    }

    modeBtn.click();
    await sleep(400);

    const option = Array.from(
      document.querySelectorAll('button, [role="menuitem"]')
    ).find((el) => {
      const content = el.textContent.toLowerCase();
      return (
        content.includes(mode.toLowerCase()) &&
        content.includes(text.toLowerCase())
      );
    });

    if (option) {
      option.click();
      await sleep(400);
      log(`✓ Switched to ${mode} mode`, "success");
    } else {
      log(`⚠ ${mode} option not found`, "warning");
    }
  } catch (err) {
    log(`⚠ Mode switch failed: ${err.message}`, "warning");
  }
}

// Handle consent dialog
async function handleConsentDialog() {
  try {
    // Look for dialog with "Agree" button
    const agreeButtons = Array.from(document.querySelectorAll("button")).filter(
      (btn) => btn.textContent.toLowerCase().includes("agree")
    );

    if (agreeButtons.length > 0) {
      log("📋 Consent dialog detected, clicking Agree...", "info");
      agreeButtons[0].click();
      await sleep(1000);
      log("✓ Consent accepted", "success");
    }
  } catch (error) {
    // Silent fail, dialog might not appear
  }
}

// Paste image into text field
async function pasteImage(imageData) {
  const textInput = await waitForElement(SELECTORS.textInput, 5000);

  // Briefly activate this tab for clipboard access
  await chrome.runtime.sendMessage({ action: "ACTIVATE_ME" });
  await sleep(300);

  // Ensure window and document are focused
  window.focus();
  document.body.focus();
  textInput.focus();
  await sleep(200);

  // Convert base64 to blob
  const response = await fetch(imageData.data);
  const blob = await response.blob();

  // Create File object
  const file = new File([blob], imageData.name, { type: blob.type });

  try {
    // Method 1: Try clipboard API (requires focus)
    const clipboardItem = new ClipboardItem({ [blob.type]: blob });
    await navigator.clipboard.write([clipboardItem]);

    // Focus and paste
    textInput.focus();
    document.execCommand("paste");
    await sleep(1500);
  } catch (clipboardError) {
    log("Clipboard API failed, using DataTransfer method...", "warning");

    // Method 2: Use DataTransfer API (fallback)
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(file);

    // Create and dispatch paste event
    const pasteEvent = new ClipboardEvent("paste", {
      clipboardData: dataTransfer,
      bubbles: true,
      cancelable: true,
    });

    textInput.focus();
    textInput.dispatchEvent(pasteEvent);
    await sleep(1500);
  }
}

// Helper: Get random integer in range
const randomInt = (min, max) =>
  Math.floor(Math.random() * (max - min + 1) + min);

// Helper: Random sleep
const randomSleep = async (min, max) => {
  const ms = randomInt(min, max);
  return new Promise((resolve) => setTimeout(resolve, ms));
};

// Improved Type Prompt
async function typePrompt(prompt) {
  const textInput = await waitForElement(SELECTORS.textInput, 5000);
  textInput.focus();

  // Clear existing text first if needed
  textInput.innerHTML = "<p><br></p>";

  // Focus the paragraph inside
  const paragraph = textInput.querySelector("p");
  if (paragraph) {
    // Focus handling
    const range = document.createRange();
    range.selectNodeContents(paragraph);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);

    const text = prompt;

    for (let i = 0; i < text.length; i++) {
      const char = text[i];

      // 1. Keydown
      textInput.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: char,
          code: "Key" + char.toUpperCase(),
          keyCode: char.charCodeAt(0),
          bubbles: true,
        })
      );

      // 2. Input/Change text
      paragraph.textContent += char;
      textInput.dispatchEvent(new Event("input", { bubbles: true }));

      // 3. Keyup
      textInput.dispatchEvent(
        new KeyboardEvent("keyup", {
          key: char,
          code: "Key" + char.toUpperCase(),
          keyCode: char.charCodeAt(0),
          bubbles: true,
        })
      );

      // Variable typing speed (fast bursts, slower pauses)
      // 10% chance to "pause" like thinking
      // if (Math.random() < 0.05) {
      //   await randomSleep(300, 600);
      // } else {
      //   await randomSleep(30, 80); // Normal typing speed
      // }
    }
  }
}
// Click send button
async function clickSendButton() {
  const sendBtn = await waitForElement(SELECTORS.sendButton, 5000);

  // Make sure button is enabled
  if (sendBtn.disabled || sendBtn.getAttribute("aria-disabled") === "true") {
    throw new Error("Send button is disabled");
  }

  sendBtn.click();
  await sleep(2000);
}

// Wait for image generation
async function waitForImageGeneration() {
  log("⏳ Waiting for image generation to start...", "info");

  // Try to wait for loader to appear (optional - might be too fast)
  try {
    await waitForElement(SELECTORS.loader, 5000);
    log("⏳ Generation started (loader detected)...", "info");

    // Wait for loader to disappear
    await waitForElementToDisappear(SELECTORS.loader, 180000); // 3 minutes
  } catch (error) {
    log("⏳ Loader not found, waiting for image directly...", "info");
  }

  // Main detection: wait for generated image to appear
  log("⏳ Waiting for generated image...", "info");

  let imgElement = null;

  try {
    imgElement = await waitForElement(SELECTORS.generatedImage, 30000); // 30 seconds max
    log("✓ Image element detected", "info");
  } catch (error) {
    retriesForGenerateImage++;
    const err = new Error("Image by Gemini is not Generated");
    err.retry = true;
    throw err;
  }

  // Wait for image to actually load (check src is valid)
  await sleep(3000);

  // Verify image has loaded
  if (imgElement.complete && imgElement.naturalHeight > 0) {
    log("✓ Image fully loaded!", "success");
    return imgElement;
  } else {
    log("⏳ Waiting for image to fully load...", "info");
    await sleep(5000); // Extra wait
  }

  // Extra wait to ensure everything is rendered and download button is ready
  await sleep(3000);
  return imgElement;
}

// Helper: Wait for element to disappear
function waitForElementToDisappear(selector, timeout = 10000) {
  return new Promise((resolve, reject) => {
    const startTime = Date.now();

    const interval = setInterval(() => {
      const element = document.querySelector(selector);

      if (!element) {
        clearInterval(interval);
        resolve();
      }

      if (Date.now() - startTime > timeout) {
        clearInterval(interval);
        reject(new Error(`Element did not disappear: ${selector}`));
      }
    }, 500);
  });
}

// Move mouse along a bezier curve for natural movement
async function smoothMouseMove(x, y) {
  const startX = window.lastMouseX || 0;
  const startY = window.lastMouseY || 0;
  window.lastMouseX = x;
  window.lastMouseY = y;

  const steps = 3; // Number of steps to reach destination
  const duration = 300 + Math.random() * 200; // Time to take

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;

    // Quadratic Bezier Curve formula
    // Control point adds randomness to the path
    const cpX = (startX + x) / 2 + (Math.random() - 0.5) * 100;
    const cpY = (startY + y) / 2 + (Math.random() - 0.5) * 100;

    const currentX =
      (1 - t) * (1 - t) * startX + 2 * (1 - t) * t * cpX + t * t * x;
    const currentY =
      (1 - t) * (1 - t) * startY + 2 * (1 - t) * t * cpY + t * t * y;

    // Dispatch mousemove event on the element under cursor (usually body)
    document.elementFromPoint(currentX, currentY)?.dispatchEvent(
      new MouseEvent("mousemove", {
        clientX: currentX,
        clientY: currentY,
        bubbles: true,
      })
    );

    await new Promise((r) => setTimeout(r, duration / steps));
  }
}

async function humanClick(element) {
  const rect = element.getBoundingClientRect();

  // // Randomize target slightly within the element (don't click exact edge)
  const x =
    rect.left + rect.width / 2 + (Math.random() - 0.5) * (rect.width * 0.6);
  const y =
    rect.top + rect.height / 2 + (Math.random() - 0.5) * (rect.height * 0.6);

  await smoothMouseMove(x, y);

  // // Hover pause
  await randomSleep(100, 300);

  element.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
  await randomSleep(50, 150); // Hold down duration
  element.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  element.click(); // Ensure logical click fires
}

async function activateMe() {
  await chrome.runtime.sendMessage({ action: "ACTIVATE_ME" });

  // log("Me Activated", "info");
}

// Download image
async function downloadImage(
  originalImageName,
  promptIndex,
  imgElement,
  imgIndex
) {
  log("⏳ Locating download button...", "info");

  let attempts = 0;
  const maxAttempts = 5;

  while (attempts < maxAttempts) {
    try {
      const downloadBtn = await waitForElement(SELECTORS.downloadButton, 10000);

      if (!imgElement) {
        throw new Error("Generated image missing");
      }

      if (!downloadBtn) {
        throw new Error("Download button not clickable");
      }

      // Extract base name without extension
      const baseName = originalImageName.replace(/\.[^/.]+$/, "");

      // Create folder path + filename: productName/productName_promptX.jpg
      const filename = `${baseName}/${baseName}_prompt${promptIndex}.jpg`;

      log(`⬇️ Downloading to: ${filename} (attempt ${attempts + 1})`, "info");

      // Click download button and intercept to rename with folder path
      await humanClick(downloadBtn);
      await activateMe();

      // Wait for download and get the download info with custom filename
      const result = await new Promise((r) => {
        chrome.runtime.sendMessage({
          action: "WAIT_FOR_DOWNLOAD",
          filename: filename
        }, r);
      });

      if (result && !result.success) {
        throw new Error("Download not started!");
      }

      log(`✅ Download started: ${filename}`, "success");
      return;
    } catch (error) {
      attempts++;
      log(`⚠️ Attempt ${attempts} failed: ${error.message}`, "warning");

      if (attempts >= maxAttempts) {
        log("❌ Image failed to download after retries", "error");
        throw error;
      }

      await sleep(2000);
    }
  }
}

// Ensure clean chat state
async function ensureNewChat() {
  const imgElement = document.querySelector(SELECTORS.generatedImage);
  const loader = document.querySelector(SELECTORS.loader);

  if (imgElement || loader) {
    log("⚠️ Previous session detected, forcing new chat...", "warning");
    await clickNewChat();
  }
}

// Click new chat
async function clickNewChat() {
  log("🔄 Clicking new chat...", "info");

  try {
    log("🔄 Finding new chat button...", "info");

    // Strategy 1: Find by data-test-id (container) and click internal link
    let newChatBtn = document.querySelector('[data-test-id="new-chat-button"]');
    let clickableElement = newChatBtn;

    if (newChatBtn) {
      const innerLink = newChatBtn.querySelector("a, button");
      if (innerLink) {
        clickableElement = innerLink;
        log("✓ Found inner link for new chat", "info");
      }
    } else {
      // Strategy 2: Find by aria-label directly
      log("⚠️ data-test-id not found, trying aria-label...", "warning");
      clickableElement = document.querySelector('[aria-label="New chat"]');
    }

    if (!clickableElement) {
      throw new Error("New chat button not found on page");
    }

    // Retry loop
    let isReset = false;
    for (let i = 0; i < 3; i++) {
      log(`🔄 Attempt ${i + 1}/3 to click new chat...`, "info");

      // Ensure visibility/clickability
      clickableElement.focus();
      clickableElement.click();

      await sleep(4000); // Wait for transition

      // Verify using multiple signals
      const imgElement = document.querySelector(SELECTORS.generatedImage);
      const loader = document.querySelector(SELECTORS.loader);
      const textInput = document.querySelector(SELECTORS.textInput);

      // Check state
      const hasImage = !!imgElement;
      const hasLoader = !!loader;

      // Relaxed input check - just log it for now
      let inputContent = "";
      if (textInput) {
        inputContent = textInput.textContent.trim();
        // console.log('Input content:', textInput.innerHTML);
      }
      const isInputLikelyEmpty = inputContent.length < 5; // Allow some artifacts

      log(
        `🔍 Check: HasImage=${hasImage}, HasLoader=${hasLoader}, InputLen=${inputContent.length}`,
        "info"
      );

      if (!hasImage && !hasLoader) {
        if (!isInputLikelyEmpty) {
          log(
            `⚠️ Input not perfectly empty but image is gone, proceeding. Content: "${inputContent.substring(
              0,
              20
            )}..."`,
            "warning"
          );
        }
        isReset = true;
        break;
      }

      log(`⚠️ Verif failed: Img=${hasImage} Loader=${hasLoader}`, "warning");

      // If failed, try to find the button again in case DOM refreshed
      try {
        const refreshedBtn = document.querySelector(SELECTORS.newChatButton);
        if (refreshedBtn) refreshedBtn.click();
      } catch (e) { }

      await sleep(2000);
    }

    if (isReset) {
      log("✓ New chat ready", "success");
    } else {
      // Force reset anyway if we can't confirm? No, that's dangerous.
      // But if only input check failed, we might want to proceed.
      // If image is still there, that is a hard fail.
      const imgElement = document.querySelector(SELECTORS.generatedImage);
      if (imgElement) {
        throw new Error("Could not remove previous image (New Chat failed)");
      } else {
        log(
          "⚠️ Could not fully verify clean state, but image is gone. Proceeding...",
          "warning"
        );
      }
    }
  } catch (error) {
    log(`❌ Failed to start new chat: ${error.message}`, "error");
    throw error;
  }
}

// Helper: Wait for element
function waitForElement(selector, timeout = 10000) {
  return new Promise((resolve, reject) => {
    const startTime = Date.now();

    const interval = setInterval(() => {
      const element = document.querySelector(selector);

      if (element) {
        clearInterval(interval);
        resolve(element);
      }

      if (Date.now() - startTime > timeout) {
        clearInterval(interval);
        reject(new Error(`Element not found: ${selector}`));
      }
    }, 200);
  });
}

// Helper: Sleep
async function sleep(ms) {
  const jitter = Math.random() * 1000; // 0-1 second variation
  return new Promise((resolve) => setTimeout(resolve, ms + jitter));
}

// Helper: Log to background
function log(message, type = "info") {
  // console.log(`[Gemini Bot] ${message}`);
  chrome.runtime
    .sendMessage({
      action: "CONTENT_LOG",
      text: message,
      type: type,
    })
    .catch(() => { });
}

// Ready
log("Content script ready", "success");
